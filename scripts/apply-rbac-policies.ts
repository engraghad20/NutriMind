import 'dotenv/config';
import { applyDatabaseSecurityPolicies, verifyDatabaseSecurityPolicies } from '../src/db/securityPolicies.ts';
import { closePoolGracefully } from '../src/db/index.ts';

async function main() {
  await applyDatabaseSecurityPolicies();
  const status = await verifyDatabaseSecurityPolicies();
  console.log('RBAC DB Policies Applied & Verified:', status);
  if (!status.auditTable || !status.roleCheck || !status.adminVerifiedCheck || !status.trigger) {
    process.exitCode = 1;
  }
}

main()
  .catch((err) => {
    console.error('Failed to apply RBAC DB policies:', err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePoolGracefully();
  });
