import type { HealthResponse } from "@customcraft/shared";
import { ExtractRequestSchema, QuoteRequestEnvelopeSchema } from "@customcraft/shared";
import express from "express";
import cors from "cors";
import type { AIClient } from "../application/ports/ai-client.js";
import { ExtractOrderService } from "../application/services/extract-order.service.js";
import { QuoteOrderService } from "../application/services/quote-order.service.js";
import { getCatalogConfig } from "../config/pricing.config.js";
import { AppError } from "../errors/app-error.js";
import type { DatasetCaptureService } from "../infrastructure/capture/dataset-capture.service.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { requestIdMiddleware } from "./middleware/request-id.js";

export interface AppDependencies {
  webOrigin: string;
  aiClient: AIClient;
  datasetCaptureService?: DatasetCaptureService;
}

export function createApp(deps: AppDependencies): express.Express {
  const app = express();
  app.disable("x-powered-by");

  const extractOrderService = new ExtractOrderService(deps.aiClient);
  const quoteOrderService = new QuoteOrderService();

  app.use(requestIdMiddleware);
  app.use(
    cors({
      origin: deps.webOrigin,
      methods: ["GET", "POST", "OPTIONS"],
      allowedHeaders: ["Content-Type", "X-Request-Id"],
      exposedHeaders: ["X-Request-Id"],
    })
  );
  app.use(express.json({ limit: "16kb" }));

  app.get("/health", (_req, res) => {
    const response: HealthResponse = { status: "ok" };
    res.status(200).json(response);
  });

  app.get("/api/catalog", (_req, res) => {
    res.status(200).json(getCatalogConfig());
  });

  app.post("/api/extract", async (req, res, next) => {
    try {
      const parsedBody = ExtractRequestSchema.safeParse(req.body);
      if (!parsedBody.success) {
        const issues = parsedBody.error.issues.map((issue) => ({
          field: issue.path.join(".") || "message",
          message: issue.message,
        }));
        throw AppError.validation(
          issues[0]?.message ?? "Permintaan ekstraksi tidak valid.",
          issues
        );
      }

      const result = await extractOrderService.execute(
        parsedBody.data.message,
        parsedBody.data.currentSpecification
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/quote", async (req, res, next) => {
    try {
      const parsedEnvelope = QuoteRequestEnvelopeSchema.safeParse(req.body);
      if (!parsedEnvelope.success) {
        const issues = parsedEnvelope.error.issues.map((issue) => ({
          field: issue.path.join(".") || "specification",
          message: issue.message,
        }));
        throw AppError.incompleteSpecification([], issues);
      }

      const result = quoteOrderService.execute(parsedEnvelope.data.specification);

      if (deps.datasetCaptureService) {
        try {
          await deps.datasetCaptureService.captureConfirmedOrder({
            sourceTurns: parsedEnvelope.data.sourceTurns,
            aiInitialSpecification: parsedEnvelope.data.aiInitialSpecification,
            confirmedSpecification: result.specification,
          });
        } catch {
          // Kegagalan penulisan dataset capture tidak boleh menggagalkan respons /api/quote
        }
      }

      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
