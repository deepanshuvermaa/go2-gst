import type { Instrumentation } from "next";
import { reportOperationalError } from "@/lib/operational-errors";

export const onRequestError: Instrumentation.onRequestError = (_error, request, context) =>
  reportOperationalError("request_failed", { route: context.routePath, method: request.method });
