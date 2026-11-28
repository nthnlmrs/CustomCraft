import type { QuoteResponse } from "@customcraft/shared";
import { calculateQuotation } from "../../domain/pricing";
import { evaluateOrderSpecification } from "../../domain/specification";
import { AppError } from "../../errors/app-error";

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
