import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarPlus, Plus, RefreshCw, RotateCcw, Send, ShieldAlert, Sparkles, Square } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  ApiError,
  apiFetch,
  streamAssistantChat,
  type StreamVerifiedMealSuggestion,
} from '../lib/api';
import { consumePendingAiPrompt } from '../lib/calcDraft';
import { localTodayIso } from '../lib/date';
import { AssistantMascot3D } from '../components/AssistantMascot3D';
import { FoodImage } from '../components/FoodImage';
import { useCuratedRecipes } from '../lib/recipesApi';
import { PageHeader, SectionCard } from '../components/ui/WorkspacePrimitives';
import type { MealType } from '../components/AddMealModal';

interface SuggestedMeal extends Omit<StreamVerifiedMealSuggestion, 'mealType'> {
  mealType: MealType;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  suggestions?: SuggestedMeal[];
  error?: boolean;
  lastPrompt?: string;
}

interface LiveContextSnapshot {
  remainingCalories: number;
  dailyCalories: number;
  proteinConsumed: number;
  proteinTarget: number;
}

function parseMealSuggestions(rawText: string): {
  cleanText: string;
  suggestions: SuggestedMeal[];
} {
  const suggestions: SuggestedMeal[] = [];
  const regex = /\[MEAL_SUGGESTION\]([\s\S]*?)\[\/MEAL_SUGGESTION\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(rawText)) !== null) {
    try {
      const obj = JSON.parse(match[1]) as SuggestedMeal;
      if (obj && (obj.titleEn || obj.titleAr)) {
        suggestions.push(obj);
      }
    } catch {
      // ignore incomplete JSON chunk during streaming
    }
  }
  const cleanText = rawText
    .replace(/\[MEAL_SUGGESTION\][\s\S]*?\[\/MEAL_SUGGESTION\]/g, '')
    .replace(/\[MEAL_SUGGESTION\][\s\S]*$/, '')
    .trim();
  return { cleanText, suggestions };
}

export function AssistantPage() {
  const { lang, t, dbUser, profile, showToast } = useApp();
  const isAr = lang === 'ar';
  const curatedRecipes = useCuratedRecipes();

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      text: t.assistant.welcomeMsg,
    },
  ]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [input, setInput] = useState('');
  const [shareContext, setShareContext] = useState(true);
  const [streaming, setStreaming] = useState(false);
  const [planDate, setPlanDate] = useState(() => localTodayIso());
  const [liveContext, setLiveContext] = useState<LiveContextSnapshot | null>(null);
  const [pendingPrompt] = useState<string | null>(() => consumePendingAiPrompt());
  const didSendPendingRef = useRef(false);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const messagesRef = useRef<ChatMessage[]>(messages);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    setMessages((prev) =>
      prev.map((m) => (m.id === 'welcome' ? { ...m, text: t.assistant.welcomeMsg } : m))
    );
  }, [t.assistant.welcomeMsg]);

  useEffect(() => {
    if (!dbUser) {
      setHistoryLoaded(true);
      return;
    }
    let active = true;
    apiFetch<{
      messages: Array<{
        id: number;
        role: 'user' | 'model';
        text: string;
        verifiedSuggestions?: SuggestedMeal[];
      }>;
    }>('/api/ai/history')
      .then((res) => {
        if (!active) return;
        if (Array.isArray(res.messages) && res.messages.length > 0) {
          setMessages([
            { id: 'welcome', role: 'model', text: t.assistant.welcomeMsg },
            ...res.messages.map((m) => ({
              id: `db-${m.id}`,
              role: m.role,
              text: m.text,
              suggestions:
                Array.isArray(m.verifiedSuggestions) && m.verifiedSuggestions.length > 0
                  ? m.verifiedSuggestions
                  : undefined,
            })),
          ]);
        }
      })
      .catch(() => {
        // fallback cleanly to welcome message
      })
      .finally(() => {
        if (active) setHistoryLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [dbUser?.id]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({
      behavior: streaming ? 'auto' : 'smooth',
      block: 'end',
    });
  }, [messages, streaming]);

  const loadLiveContext = useCallback(async () => {
    try {
      const today = localTodayIso();
      const res = await apiFetch<{
        goals: { dailyCalories: number; proteinG: number };
        consumed: { calories: number; proteinG: number };
      }>(`/api/dashboard?date=${today}`);
      setLiveContext({
        remainingCalories: Math.max(0, Math.round(res.goals.dailyCalories - res.consumed.calories)),
        dailyCalories: Math.round(res.goals.dailyCalories),
        proteinConsumed: Math.round(res.consumed.proteinG),
        proteinTarget: Math.round(res.goals.proteinG),
      });
    } catch {
      // optional header snapshot; ignore errors
    }
  }, []);

  useEffect(() => {
    loadLiveContext();
  }, [loadLiveContext]);

  const handleStopStream = useCallback(() => {
    streamAbortRef.current?.abort();
  }, []);

  const sendMessage = useCallback(
    async (textToSend: string) => {
      const clean = textToSend.trim();
      if (!clean || streaming) return;

      streamAbortRef.current?.abort();
      const abortController = new AbortController();
      streamAbortRef.current = abortController;

      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: clean,
      };
      const botId = `m-${Date.now() + 1}`;
      const historyForApi = messagesRef.current
        .filter((m) => m.id !== 'welcome' && !m.error && m.text.trim().length > 0)
        .map((m) => ({ role: m.role, text: m.text }));

      setMessages((prev) => [...prev, userMsg, { id: botId, role: 'model', text: '' }]);
      setInput('');
      setStreaming(true);

      let accumulated = '';
      let rafId: number | null = null;
      const flushStreamText = () => {
        rafId = null;
        if (abortController.signal.aborted) return;
        const { cleanText, suggestions } = parseMealSuggestions(accumulated);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === botId ? { ...m, text: cleanText, suggestions, error: false } : m
          )
        );
      };
      try {
        await streamAssistantChat({
          message: clean,
          history: historyForApi,
          lang,
          sharePersonalContext: shareContext,
          signal: abortController.signal,
          onChunk: (chunk) => {
            if (abortController.signal.aborted) return;
            accumulated += chunk;
            if (rafId === null) {
              rafId = window.requestAnimationFrame(flushStreamText);
            }
          },
          onVerifiedSuggestions: (verified) => {
            if (rafId !== null) {
              window.cancelAnimationFrame(rafId);
              rafId = null;
            }
            if (abortController.signal.aborted) return;
            const { cleanText } = parseMealSuggestions(accumulated);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === botId
                  ? {
                      ...m,
                      text: cleanText || m.text,
                      suggestions: verified as SuggestedMeal[],
                    }
                  : m
              )
            );
          },
        });
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          flushStreamText();
        }
      } catch (err: unknown) {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
        if (err instanceof ApiError && err.code === 'CANCELLED') {
          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== botId) return m;
              if (m.text.trim().length > 0) return m;
              return {
                ...m,
                text: isAr ? 'تم إيقاف الرد.' : 'Response stopped.',
                error: false,
              };
            })
          );
          return;
        }

        let errorText = isAr
          ? 'تعذر الاتصال بالمساعد الذكي حاليًا. يرجى المحاولة مرة أخرى.'
          : 'Could not reach the AI assistant right now. Please try again.';

        if (err instanceof ApiError) {
          if (err.status === 0 || err.message === 'OFFLINE') {
            errorText = t.common.offlineBanner;
          } else if (err.status === 503 || err.code === 'AI_NOT_CONFIGURED') {
            errorText = t.assistant.aiNotConfigured;
          } else if (err.status === 429 || err.code === 'RATE_LIMIT') {
            errorText = t.assistant.aiRateLimit;
          } else if (err.message) {
            errorText = err.message;
          }
        } else if (err instanceof Error && err.message === 'OFFLINE') {
          errorText = t.common.offlineBanner;
        }

        setMessages((prev) =>
          prev.map((m) =>
            m.id === botId
              ? {
                  ...m,
                  text: errorText,
                  error: true,
                  lastPrompt: clean,
                }
              : m
          )
        );
      } finally {
        if (streamAbortRef.current === abortController) {
          streamAbortRef.current = null;
        }
        setStreaming(false);
      }
    },
    [isAr, lang, shareContext, streaming, t]
  );

  useEffect(() => {
    if (historyLoaded && pendingPrompt && !didSendPendingRef.current) {
      didSendPendingRef.current = true;
      sendMessage(pendingPrompt);
    }
  }, [historyLoaded, pendingPrompt, sendMessage]);

  const handleAddToToday = async (s: SuggestedMeal) => {
    try {
      await apiFetch('/api/meals', {
        method: 'POST',
        body: JSON.stringify({
          logDate: localTodayIso(),
          mealType: s.mealType || 'lunch',
          titleEn: s.titleEn || s.titleAr,
          titleAr: s.titleAr || s.titleEn,
          foodId: s.foodId ?? null,
          recipeId: s.recipeId ?? undefined,
          quantityGrams: s.quantityGrams || 250,
          servingsCount: 1,
          calories: s.calories,
          proteinG: s.proteinG,
          carbsG: s.carbsG,
          fatsG: s.fatsG,
          imageKey: `meal_${s.mealType || 'lunch'}`,
          sourceType: 'ai_assistant',
        }),
      });
      showToast(t.meals.addedSuccess);
      await loadLiveContext();
    } catch {
      showToast(
        isAr ? 'تعذر إضافة الوجبة الآن.' : 'Could not add meal right now.',
        'error'
      );
    }
  };

  const handleAddToPlanner = async (s: SuggestedMeal) => {
    try {
      await apiFetch('/api/planner', {
        method: 'POST',
        body: JSON.stringify({
          planDate,
          mealType: s.mealType || 'lunch',
          titleEn: s.titleEn || s.titleAr,
          titleAr: s.titleAr || s.titleEn,
          foodId: s.foodId ?? null,
          recipeId: s.recipeId ?? undefined,
          quantityGrams: s.quantityGrams || 250,
          calories: s.calories,
          proteinG: s.proteinG,
          carbsG: s.carbsG,
          fatsG: s.fatsG,
          imageKey: `meal_${s.mealType || 'lunch'}`,
        }),
      });
      showToast(t.meals.addedToPlanSuccess);
    } catch {
      showToast(
        isAr ? 'تعذر الإضافة إلى مخطط الوجبات.' : 'Could not add to meal planner.',
        'error'
      );
    }
  };

  const handleResetChat = async () => {
    if (streaming) return;
    try {
      await apiFetch('/api/ai/history', { method: 'DELETE' });
      setMessages([
        {
          id: 'welcome',
          role: 'model',
          text: t.assistant.welcomeMsg,
        },
      ]);
      showToast(t.assistant.historyCleared, 'info');
    } catch {
      showToast(
        isAr ? 'تعذر مسح سجل المحادثة.' : 'Could not clear conversation history.',
        'error'
      );
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={isAr ? 'الاستشارة الغذائية الذكية' : 'AI Nutrition Studio'}
        title={t.assistant.title}
        subtitle={t.assistant.subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {messages.length > 1 && (
              <button
                type="button"
                disabled={streaming}
                onClick={handleResetChat}
                className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-[#0E1A15] border border-[#E9EAE3] dark:border-white/10 hover:bg-[#F8F7F1] dark:hover:bg-[#13231C] text-xs font-semibold text-[#5B655D] dark:text-[#9CB0A3] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t.assistant.clearHistory}</span>
              </button>
            )}
            <label className="min-h-[40px] inline-flex items-center gap-2.5 px-3.5 rounded-xl bg-white dark:bg-[#0E1A15] border border-[#E9EAE3] dark:border-white/10 text-xs font-medium text-[#202923] dark:text-[#EEF3EF] cursor-pointer">
              <input
                type="checkbox"
                checked={shareContext}
                onChange={(e) => setShareContext(e.target.checked)}
                className="accent-[#102D22] dark:accent-[#66C48C] w-4 h-4"
              />
              <span>{t.assistant.contextToggle}</span>
            </label>
          </div>
        }
      />

      <SectionCard elevated className="overflow-hidden flex flex-col min-h-[540px] min-w-0">
        {/* Top Context & Safety Boundary Strip */}
        <div className="px-4 sm:px-6 py-4 bg-[#F8F7F1] dark:bg-[#13231C] border-b border-[#E9EAE3] dark:border-white/9 flex flex-col lg:flex-row lg:items-center justify-between gap-4 min-w-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <AssistantMascot3D className="w-12 h-12 sm:w-14 sm:h-14 shrink-0" />
            <div className="space-y-1 min-w-0">
              <p className="text-sm font-semibold text-[#202923] dark:text-[#EEF3EF] truncate">
                {isAr ? 'مساعد NutriMind الغذائي' : 'NutriMind Nutrition Assistant'}
              </p>
              <p className="text-xs text-[#5B655D] dark:text-[#9CB0A3] leading-relaxed max-w-xl">
                <ShieldAlert className="w-3.5 h-3.5 inline me-1 text-[#245B43] dark:text-[#A9C98D]" />
                {t.assistant.disclaimer}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-[#5B655D] dark:text-[#9CB0A3] shrink-0">
            {shareContext && liveContext && (
              <div className="flex flex-wrap items-center gap-2 nm-num">
                {profile?.goalType && (
                  <>
                    <span className="font-semibold text-[#102D22] dark:text-[#A9C98D]">
                      {profile.goalType === 'lose' || profile.goalType === 'lose_weight'
                        ? t.onboarding.lose
                        : profile.goalType === 'gain' ||
                            profile.goalType === 'gain_weight' ||
                            profile.goalType === 'build_muscle'
                          ? t.onboarding.gain
                          : t.onboarding.maintain}
                    </span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span>
                  {t.dashboard.remaining}:{' '}
                  <strong className="text-[#202923] dark:text-[#EEF3EF]">
                    {liveContext.remainingCalories} {t.common.kcal}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {t.common.protein}:{' '}
                  <strong className="text-[#102D22] dark:text-[#A9C98D]">
                    {liveContext.proteinConsumed}/{liveContext.proteinTarget}g
                  </strong>
                </span>
              </div>
            )}

            <label className="inline-flex items-center gap-1.5 text-xs text-[#5B655D] dark:text-[#9CB0A3] bg-white dark:bg-[#0E1A15] border border-[#E9EAE3] dark:border-white/10 rounded-xl px-2.5 py-1.5">
              <span>{t.meals.targetDate}:</span>
              <input
                type="date"
                value={planDate}
                onChange={(e) => e.target.value && setPlanDate(e.target.value)}
                className="bg-transparent text-[#202923] dark:text-[#EEF3EF] font-semibold nm-num focus:outline-none"
              />
            </label>
          </div>
        </div>

        {/* Messages Thread */}
        <div className="flex-1 min-h-[320px] max-h-[58vh] p-4 sm:p-6 space-y-5 overflow-y-auto">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[90%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                  msg.role === 'user'
                    ? 'bg-[#102D22] dark:bg-[#245B43] text-white shadow-sm'
                    : msg.error
                      ? 'bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 border border-red-200/70 dark:border-red-500/30'
                      : 'bg-[#F8F7F1] dark:bg-[#13231C] border border-[#E9EAE3] dark:border-white/8 text-[#202923] dark:text-[#EEF3EF]'
                }`}
              >
                {msg.text ? (
                  msg.text
                ) : streaming ? (
                  <span className="inline-flex items-center gap-2 text-[#5B655D] dark:text-[#9CB0A3]">
                    <Sparkles className="w-3.5 h-3.5 text-[#245B43] dark:text-[#A9C98D]" />
                    <span className="text-xs font-medium">
                      {isAr ? 'جاري التفكير والكتابة...' : 'Thinking & typing...'}
                    </span>
                  </span>
                ) : (
                  ''
                )}

                {msg.error && msg.lastPrompt && (
                  <div className="mt-2.5">
                    <button
                      type="button"
                      disabled={streaming}
                      onClick={() => sendMessage(msg.lastPrompt!)}
                      className="min-h-[32px] px-3 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{t.common.retry}</span>
                    </button>
                  </div>
                )}
              </div>

              {msg.suggestions && msg.suggestions.length > 0 && (
                <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full max-w-2xl">
                  {msg.suggestions.map((s, i) => {
                    const isVerified =
                      s.verification === 'verified_recipe' || s.verification === 'verified_food';
                    const matchedRecipe = curatedRecipes.find(
                      (r) =>
                        (s.recipeId && r.id === s.recipeId) ||
                        r.titleEn.toLowerCase() === (s.titleEn || '').toLowerCase() ||
                        r.titleAr === s.titleAr
                    );
                    return (
                      <div
                        key={i}
                        className="rounded-2xl bg-white dark:bg-[#0E1A15] border border-[#E9EAE3] dark:border-white/10 p-3 space-y-2.5 shadow-[0_8px_24px_-18px_rgba(16,45,34,0.16)]"
                      >
                        <div className="flex items-start gap-3">
                          <FoodImage
                            src={matchedRecipe?.imageUrl}
                            thumbSrc={matchedRecipe?.imageThumbUrl}
                            imageKey={matchedRecipe?.imageKey || s.recipeId || `meal_${s.mealType || 'lunch'}`}
                            mealType={s.mealType || 'lunch'}
                            alt={isAr ? s.titleAr : s.titleEn}
                            className="w-14 h-14 rounded-xl shrink-0"
                          />
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-sm font-semibold text-[#202923] dark:text-[#EEF3EF] leading-snug">
                                {isAr ? s.titleAr : s.titleEn}
                              </p>
                              {s.verification && (
                                <span
                                  className={`shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                                    isVerified
                                      ? 'bg-[#DCEBDD] dark:bg-[#162C22] text-[#102D22] dark:text-[#A9C98D]'
                                      : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                                  }`}
                                >
                                  {isVerified
                                    ? isAr
                                      ? 'موثقة'
                                      : 'Verified'
                                    : isAr
                                      ? 'تقدير تقريبي'
                                      : 'Estimated'}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[#5B655D] dark:text-[#9CB0A3] nm-num">
                              {s.quantityGrams}g · {Math.round(s.calories)} {t.common.kcal} · P{' '}
                              {s.proteinG}g · C {s.carbsG}g · F {s.fatsG}g
                            </p>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleAddToToday(s)}
                            className="flex-1 min-h-[36px] px-2.5 rounded-lg bg-[#102D22] dark:bg-[#66C48C] hover:bg-[#245B43] text-white dark:text-[#08120E] text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{t.assistant.addSuggestedMeal}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAddToPlanner(s)}
                            className="min-h-[36px] px-2.5 rounded-lg bg-[#F8F7F1] dark:bg-[#13231C] border border-[#E9EAE3] dark:border-white/10 text-[#202923] dark:text-[#EEF3EF] text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer transition-colors hover:bg-[#DCEBDD]/50"
                          >
                            <CalendarPlus className="w-3.5 h-3.5" />
                            <span>{t.assistant.addSuggestedPlan}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
          <div ref={threadEndRef} />
        </div>

        {/* Quick Prompts + Composer */}
        <div className="p-4 sm:p-5 border-t border-[#E9EAE3] dark:border-white/9 bg-[#F8F7F1] dark:bg-[#13231C] space-y-3">
          <div className="flex flex-wrap gap-2">
            {t.assistant.quickPrompts.map((q) => (
              <button
                key={q}
                type="button"
                disabled={streaming}
                onClick={() => sendMessage(q)}
                className="min-h-[36px] px-3.5 rounded-xl bg-white dark:bg-[#0E1A15] border border-[#E9EAE3] dark:border-white/10 hover:border-[#245B43] hover:bg-[#DCEBDD]/35 dark:hover:border-[#66C48C] text-xs font-medium text-[#202923] dark:text-[#EEF3EF] transition-colors cursor-pointer text-start"
              >
                {q}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            className="flex gap-2.5"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t.assistant.placeholder}
              disabled={streaming}
              className="flex-1 min-w-0 min-h-[46px] px-4 rounded-xl bg-white dark:bg-[#0E1A15] border border-[#E9EAE3] dark:border-white/12 text-sm text-[#202923] dark:text-[#EEF3EF] placeholder:text-[#778078] focus:outline-none focus:ring-2 focus:ring-[#245B43] dark:focus:ring-[#66C48C]"
            />
            {streaming ? (
              <button
                type="button"
                onClick={handleStopStream}
                className="min-h-[46px] px-4 sm:px-5 rounded-xl bg-red-700 hover:bg-red-800 text-white text-sm font-semibold inline-flex items-center gap-2 shrink-0 cursor-pointer transition-colors"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span className="hidden sm:inline">{isAr ? 'إيقاف' : 'Stop'}</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="min-h-[46px] px-4 sm:px-5 rounded-xl bg-[#102D22] dark:bg-[#66C48C] hover:bg-[#245B43] disabled:opacity-50 text-white dark:text-[#08120E] text-sm font-semibold inline-flex items-center gap-2 shrink-0 cursor-pointer transition-colors"
              >
                <Send className="w-4 h-4 rtl:rotate-180" />
                <span className="hidden sm:inline">{t.assistant.send}</span>
              </button>
            )}
          </form>
        </div>
      </SectionCard>
    </div>
  );
}
