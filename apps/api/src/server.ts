import path from "node:path";
import dotenv from "dotenv";
import { loadBackendEnv } from "./config/env.js";
import { createApp } from "./http/app.js";
import { OpenAICompatibleClient } from "./infrastructure/ai/openai-compatible.client.js";
import { DatasetCaptureService } from "./infrastructure/capture/dataset-capture.service.js";

dotenv.config({ path: path.resolve(__dirname, "../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });

function bootstrap(): void {
  let env;
  try {
    env = loadBackendEnv(process.env);
  } catch (error) {
    const safeMessage =
      error instanceof Error
        ? error.message
        : "Konfigurasi environment backend gagal dimuat.";
    console.error(`[Startup Error] ${safeMessage}`);
    process.exit(1);
  }

  const aiClient = new OpenAICompatibleClient({
    baseURL: env.AI_BASE_URL,
    apiKey: env.AI_API_KEY,
    model: env.AI_MODEL,
    timeoutMs: env.AI_TIMEOUT_MS,
    defaultStrategy: "few-shot-repair",
  });

  const capturedDatasetPath = path.resolve(
    __dirname,
    "../../../eval/captured-dataset.json"
  );
  const datasetCaptureService = new DatasetCaptureService({
    enabled: env.ENABLE_DATASET_CAPTURE,
    filePath: capturedDatasetPath,
  });

  const app = createApp({
    webOrigin: env.WEB_ORIGIN,
    aiClient,
    datasetCaptureService,
  });

  app.listen(env.API_PORT, () => {
    console.info(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        event: "server_started",
        port: env.API_PORT,
        webOrigin: env.WEB_ORIGIN,
      })
    );
  });
}

bootstrap();
