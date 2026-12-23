CREATE TABLE "routes" (
	"kind" text NOT NULL,
	"service_number" text NOT NULL,
	"data" jsonb,
	"fetched_at" timestamp with time zone NOT NULL,
	CONSTRAINT "routes_kind_service_number_pk" PRIMARY KEY("kind","service_number")
);
