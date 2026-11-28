import type { QuoteResponse } from "@customcraft/shared";
import { calculateQuotation } from "../../domain/pricing.js";
import { evaluateOrderSpecification } from "../../domain/specification.js";
import { AppError } from "../../errors/app-error.js";

export class QuoteOrderService {
  execute(specificationInput: Record<string, unknown>): QuoteResponse {
    const evaluation = evaluateOrderSpecification(specificationInput);

    if (evaluation.status !== "ready" || !evaluation.confirmedSpecification) {
      throw AppError.incompleteSpecification(
        evaluation.missingFields,
        evaluation.validationIssues
      );
    }

    const quotation = calculateQuotation(evaluation.confirmedSpecification);

    return {
      specification: evaluation.confirmedSpecification,
      quotation,
    };
  }
}
