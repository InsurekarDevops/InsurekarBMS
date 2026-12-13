import { assertPermission, getServerVisibilityScope } from "@/lib/rbac";
import { isMissingRelation } from "@/lib/db-errors";
import { todayInKarachi } from "@/lib/notifications";
import {
  canDeleteReminder,
  canModifyReminder,
  type ReminderScopeLike,
} from "@/lib/renewal-reminders";
import {
  listReminderClientOptions,
  listReminderCreatorOptions,
  listRenewalReminders,
} from "@/db/queries/renewal-reminders.queries";
import { RenewalRemindersClient } from "@/components/renewals/RenewalRemindersClient";
import { Card, CardContent } from "@/components/ui/card";

export const dynamic = "force-dynamic";

const MIGRATION_FILE = "drizzle/migrations/0037_renewal_reminders_and_notifications.sql";

export default async function RenewalRemindersPage() {
  await assertPermission("renewals.reminders", "view");
  const scope = await getServerVisibilityScope();
  const today = todayInKarachi();

  let rows: Awaited<ReturnType<typeof listRenewalReminders>>;
  let clientOptions: Awaited<ReturnType<typeof listReminderClientOptions>>;
  let creatorOptions: Awaited<ReturnType<typeof listReminderCreatorOptions>>;

  try {
    [rows, clientOptions, creatorOptions] = await Promise.all([
      listRenewalReminders(scope),
      listReminderClientOptions(),
      listReminderCreatorOptions(scope),
    ]);
  } catch (error) {
    if (!isMissingRelation(error)) throw error;

    // A pending migration is an operator problem, not a broken page: say which
    // file to run instead of showing a 500.
    console.error("[renewals/reminders] reminder tables are missing. Apply", MIGRATION_FILE, error);
    return (
      <div className="p-6 max-w-[1440px] mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Renewal Reminders</h1>
          <p className="text-sm text-muted-foreground">
            Manual follow-up reminders for client renewals.
          </p>
        </div>
        <Card>
          <CardContent className="p-6 space-y-2">
            <p className="text-sm font-medium text-amber-700 dark:text-amber-400">
              Database migration pending
            </p>
            <p className="text-sm text-muted-foreground">
              The reminder tables have not been created in this database yet. Apply{" "}
              <code className="rounded bg-muted px-1 py-0.5 text-xs">{MIGRATION_FILE}</code> and
              reload this page.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const scopeLike: ReminderScopeLike = {
    all: scope.all,
    role: scope.role,
    profileId: scope.profileId,
    ledTeamIds: scope.ledTeamIds,
  };

  return (
    <RenewalRemindersClient
      today={today}
      rows={rows.map((row) => ({
        ...row,
        canEdit: canModifyReminder(scopeLike, row),
        canDelete: canDeleteReminder(scopeLike, row),
      }))}
      clientOptions={clientOptions}
      creatorOptions={creatorOptions}
      showCreatorFilter={scope.role !== "do"}
    />
  );
}
