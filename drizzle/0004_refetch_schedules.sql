-- Timetables gained coach position: fetch every stored timetable again at its next lookup.
UPDATE "schedules" SET "fetched_at" = 'epoch';
