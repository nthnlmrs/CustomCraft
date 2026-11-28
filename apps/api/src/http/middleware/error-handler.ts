import type { ApiErrorPayload } from "@customcraft/shared";
import type { NextFunction, Request, Response } from "express";
import { AppError } from "../../errors/app-error.js";
import { logSafeRequestError } from "../logger.js";

interface BodyParserError extends Error {
  status?: number;
  type?: string;
}

export function notFoundHandler(req: Request, res: Response): void {
  const payload: ApiErrorPayload = {
    error: {
      code: "NOT_FOUND",
      message: "Endpoint tidak ditemukan.",
    },
    requestId: req.requestId,
  };
  res.status(404).json(payload);
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const requestId = req.requestId;

  if (err instanceof AppError) {
    logSafeRequestError({
      level: err.statusCode >= 500 ? "error" : "warn",
      requestId,
      method: req.method,
      path: req.path,
      statusCode: err.statusCode,
      errorCode: err.code,
    });

    const payload: ApiErrorPayload = {
      error: {
        code: err.code,
        message: err.message,
        ...(err.missingFields !== undefined
          ? { missingFields: err.missingFields }
          : {}),
        ...(err.validationIssues !== undefined
          ? { validationIssues: err.validationIssues }
          : {}),
      },
      requestId,
    };

    res.status(err.statusCode).json(payload);
    return;
  }

  const parserErr = err as BodyParserError | undefined;
  if (parserErr?.type === "entity.too.large" || parserErr?.status === 413) {
    logSafeRequestError({
      level: "warn",
      requestId,
      method: req.method,
      path: req.path,
      statusCode: 413,
      errorCode: "PAYLOAD_TOO_LARGE",
    });

    res.status(413).json({
      error: {
        code: "PAYLOAD_TOO_LARGE",
        message: "Ukuran payload permintaan melebihi batas maksimum.",
      },
      requestId,
    } satisfies ApiErrorPayload);
    return;
  }

  if (err instanceof SyntaxError && parserErr?.status === 400) {
    logSafeRequestError({
      level: "warn",
      requestId,
      method: req.method,
      path: req.path,
      statusCode: 400,
      errorCode: "VALIDATION_ERROR",
    });

    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Format JSON pada body permintaan tidak valid.",
      },
      requestId,
    } satisfies ApiErrorPayload);
    return;
  }

  logSafeRequestError({
    level: "error",
    requestId,
    method: req.method,
    path: req.path,
    statusCode: 500,
    errorCode: "INTERNAL_SERVER_ERROR",
  });

  res.status(500).json({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "Terjadi kesalahan internal pada server.",
    },
    requestId,
  } satisfies ApiErrorPayload);
}
