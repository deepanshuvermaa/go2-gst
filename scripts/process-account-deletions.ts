import "dotenv/config";
import { processAccountDeletions } from "../src/lib/account-data";
import { db } from "../src/lib/db";

void processAccountDeletions()
  .then((result) => {
    console.log(JSON.stringify(result));
    if (result.failed) process.exitCode = 1;
  })
  .catch(() => { console.error(JSON.stringify({ event: "account_deletion_job_failed" })); process.exitCode = 1; })
  .finally(() => db.$disconnect());
