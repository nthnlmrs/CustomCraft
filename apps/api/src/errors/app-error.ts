import type {
  ApiErrorCode,
  OrderSpecificationField,
  ValidationIssue,
} from "@customcraft/shared";

export interface AppErrorOptions {
  code: ApiErrorCode;
  statusCode: number;
  message: string;
  missingFields?: OrderSpecificationField[];
  validationIssues?: ValidationIssue[];
}

export class AppError extends Error {
  public readonly code: ApiErrorCode;
  public readonly statusCode: number;
  public readonly missingFields?: OrderSpecificationField[];
  public readonly validationIssues?: ValidationIssue[];

  constructor(options: AppErrorOptions) {
    super(options.message);
    this.name = "AppError";
    this.code = options.code;
    this.statusCode = options.statusCode;
    this.missingFields = options.missingFields;
    this.validationIssues = options.validationIssues;
  }

  static configuration(message: string): AppError {
    return new AppError({
      code: "AI_CONFIGURATION_ERROR",
      statusCode: 500,
      message,
    });
  }

  static validation(
    message: string,
    validationIssues: ValidationIssue[] = []
  ): AppError {
    return new AppError({
      code: "VALIDATION_ERROR",
      statusCode: 400,
      message,
      validationIssues,
    });
  }

  static incompleteSpecification(
    missingFields: OrderSpecificationField[],
    validationIssues: ValidationIssue[]
  ): AppError {
    return new AppError({
      code: "INCOMPLETE_SPECIFICATION",
      statusCode: 400,
      message: "Spesifikasi pesanan belum lengkap.",
      missingFields,
      validationIssues,
    });
  }

  static ai(
    code:
      | "AI_CONFIGURATION_ERROR"
      | "AI_CONNECTION_ERROR"
      | "AI_AUTHENTICATION_ERROR"
      | "AI_RATE_LIMIT_ERROR"
      | "AI_MODEL_NOT_FOUND"
      | "AI_TIMEOUT_ERROR"
      | "AI_INVALID_RESPONSE"
      | "AI_PROVIDER_ERROR",
    statusCode: number,
    message: string
  ): AppError {
    return new AppError({
      code,
      statusCode,
      message,
    });
  }
}
