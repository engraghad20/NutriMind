import { motion, useReducedMotion } from 'motion/react';
import { FOOD_IMAGE_MAP } from '../lib/foodVisuals';

export function AssistantMascot3D({
  className = '',
  rounded = 'full',
}: {
  className?: string;
  rounded?: 'full' | 'card';
}) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      whileHover={prefersReducedMotion ? undefined : { scale: 1.03, rotate: 1.2 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className={`relative overflow-hidden ${
        rounded === 'card'
          ? 'rounded-3xl ring-1 ring-[#234E36]/12 dark:ring-white/15 shadow-[0_18px_40px_-14px_rgba(35,78,54,0.28)]'
          : 'rounded-full ring-2 ring-[#4EA854]/30 shadow-[0_14px_34px_-10px_rgba(35,78,54,0.35)]'
      } bg-[#DCE6D5] dark:bg-[#18251D] ${className}`}
    >
      <img
        src={FOOD_IMAGE_MAP.assistant_robot_3d}
        width={112}
        height={112}
        decoding="async"
        loading="lazy"
        alt="NutriMind 3D AI Nutrition Assistant"
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover scale-105"
      />
      {/* Soft ambient botanical glow */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#234E36]/10 via-transparent to-white/10"
      />
    </motion.div>
  );
}
