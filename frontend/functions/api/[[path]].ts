import { apiApp } from '../../worker/index';
import type { WorkerEnv } from '../../worker/types';

export const onRequest: PagesFunction<WorkerEnv> = (context) => {
  return apiApp.fetch(context.request, context.env);
};
