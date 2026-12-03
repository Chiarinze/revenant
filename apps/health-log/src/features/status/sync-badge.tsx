import type { RecordSyncStatus } from "@revenant/core";
import { CloudCheck, MonitorSmartphone } from "lucide-react";
import { useRecordStatus } from "../../hooks/useSpace";
import type { HealthSchema } from "../../schema";
import type { Team } from "../../space/open-team";

/** Says whether one record is saved only on this phone or already synced. */
export function SyncBadge({ status }: { status: RecordSyncStatus }) {
  const local = status === "local";
  return (
    <span
      data-sync={status}
      className={`inline-flex min-h-6 items-center gap-1 rounded-full px-2 text-xs font-semibold ${
        local ? "bg-amber-100 text-amber-900" : "bg-green-100 text-green-900"
      }`}
    >
      {local ? <MonitorSmartphone aria-hidden="true" size={14} /> : <CloudCheck aria-hidden="true" size={14} />}
      {local ? "on this device only" : "synced"}
    </span>
  );
}

/** A `SyncBadge` that follows one record in the team. */
export function RecordSyncBadge({
  space,
  collection,
  id,
}: {
  space: Team;
  collection: keyof HealthSchema["collections"];
  id: string;
}) {
  return <SyncBadge status={useRecordStatus(space, collection, id)} />;
}
