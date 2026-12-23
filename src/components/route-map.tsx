"use client";

import { decode } from "@mapbox/polyline";
import * as Dialog from "@radix-ui/react-dialog";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import type { Schedule } from "@/lib/api/schemas";
import { placeName } from "@/lib/client/format";
import { useNow, useRoute } from "@/lib/client/hooks";
import { currentRuns, placeStops, type Point, positionAt } from "@/lib/journey";
import { Icon, paths, Spinner } from "./ui";

// The map library is large: loaded when a map opens.
const RouteMapView = dynamic(() => import("./map"), { ssr: false, loading: () => <Center><Spinner /></Center> });

const Center = ({ children }: { children: React.ReactNode }) => (
  <div className="flex size-full items-center justify-center px-8 text-center text-[15px] text-secondary">{children}</div>
);

interface Props {
  schedule: Schedule;
  /** Indexes in the schedule's stops of the traveller's part. */
  trip?: { board: number; leave: number };
  /** The date the traveller's train starts its run. Without it, every run on its way now is shown. */
  start?: string | null;
}

function RouteMap({ schedule, trip, start }: Props) {
  const { route, error, isLoading } = useRoute(schedule.kind, schedule.serviceNumber);
  const now = useNow();
  const board = trip && schedule.stops[trip.board];
  const leave = trip && schedule.stops[trip.leave];

  const drawn = useMemo(() => {
    if (!route?.path) return null;
    const path = decode(route.path).map(([lat, lng]): Point => [lng, lat]);
    const stops = placeStops(schedule.stops, path, route.places);
    const [from, to] = [board, leave].map((end) => stops.find((s) => s.stop === end)?.at);
    const codes = new Set(schedule.stops.map((s) => s.place.code));
    return { path, stops, passed: route.places.filter((p) => !codes.has(p.code)), yours: from !== undefined && to !== undefined ? ([from, to] as [number, number]) : null };
  }, [route, schedule, board, leave]);

  const positions = useMemo(
    () => (drawn ? (start ? [start] : currentRuns(schedule, now)).flatMap((run) => positionAt(drawn.stops, drawn.path, run, now) ?? []) : []),
    [drawn, schedule, start, now],
  );
  const trains = useMemo(() => positions.map((p) => p.point), [positions]);

  if (!drawn) {
    if (route || (!isLoading && !error)) return <Center>There is no map for this train.</Center>;
    if (error) return <Center>Couldn&apos;t download the route. Check your connection and try again.</Center>;
    return <Center><Spinner /></Center>;
  }
  return (
    <>
      <div className="min-h-0 flex-1">
        <RouteMapView {...drawn} trains={trains} />
      </div>
      <p className="px-5 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] text-[13px] text-secondary">
        {positions.length > 0 && (
          <b className="font-semibold text-label">
            {positions.map(({ last, next }) => (next ? `Now between ${placeName(last.place)} and ${placeName(next.place)}` : `Now at ${placeName(last.place)}`)).join(". ")}.{" "}
          </b>
        )}
        {positions.length > 0 ? "Estimated from the timetable only. Delays are not counted." : "While the train runs, a dot shows where it should be by the timetable."}
      </p>
    </>
  );
}

/** Opens the service's route on a full-screen map. */
export function RouteMapButton({ className, ...props }: Props & { className: string }) {
  const [open, setOpen] = useState(false);
  const { schedule } = props;
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger className={`flex items-center justify-center gap-2 text-link ${className}`}>
        <Icon d={paths.map} size={18} />
        Route map
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 animate-fade bg-[#1c1c1e]/35" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-white pt-[env(safe-area-inset-top)] outline-none lg:inset-8 lg:animate-pop lg:rounded-2xl lg:shadow-raised"
        >
          <div className="flex items-center gap-3 px-5 py-3">
            <Dialog.Title className="min-w-0 flex-1 truncate text-[17px] font-semibold">
              {schedule.serviceNumber} {schedule.serviceName}
            </Dialog.Title>
            <Dialog.Close aria-label="Close" className="flex size-11 items-center justify-center rounded-full bg-grouped lg:size-9">
              <Icon d={paths.close} size={18} width={2.4} />
            </Dialog.Close>
          </div>
          <RouteMap {...props} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
