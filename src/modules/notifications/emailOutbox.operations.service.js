import * as outboxDb from "./emailOutbox.db.js";
import { getEmailFailureCategory } from "./emailOutbox.errors.js";
import { getEmailOutboxWorkerStatus } from "./emailOutbox.worker.js";

export const getEmailOutboxOperationalSummary = async () => {
  const snapshot = await outboxDb.getEmailOutboxOperationalSnapshot();

  return {
    generatedAt: snapshot.generatedAt,
    worker: getEmailOutboxWorkerStatus(),
    queue: {
      countsByStatusAndType: snapshot.countsByStatusAndType,
      duePending: snapshot.duePending,
      staleProcessing: snapshot.staleProcessing,
      deadCount: snapshot.deadCount,
    },
    recentDeadJobs: snapshot.deadJobs.map((job) => ({
      id: job.id,
      type: job.type,
      attempts: job.attempts,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
      failureCategory: getEmailFailureCategory(job.lastError),
    })),
  };
};
