CREATE TABLE "ExperimentEvent" (
    "id" TEXT NOT NULL,
    "experiment" TEXT NOT NULL,
    "variant" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ExperimentEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ExperimentEvent_experiment_variant_event_idx" ON "ExperimentEvent"("experiment", "variant", "event");
