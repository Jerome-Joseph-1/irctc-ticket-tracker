-- Routes gained the names of places: fetch every stored route again at its next lookup.
UPDATE "routes" SET "fetched_at" = 'epoch';
