import type { ExtractResponse, RawOrderSpecification } from "@customcraft/shared";
import {
  RawOrderSpecificationSchema,
  normalizeSpecificationRecord,
} from "@customcraft/shared";
import {
  evaluateOrderSpecification,
  mergeOrderSpecifications,
} from "../../domain/specification.js";
import type { AIClient } from "../ports/ai-client.js";

export class ExtractOrderService {
  constructor(private readonly aiClient: AIClient) {}

  async execute(
    message: string,
    currentSpecification?: RawOrderSpecification
  ): Promise<ExtractResponse> {
    // AI hanya menerima pesan terbaru dan tidak pernah diminta melakukan merge.
    const rawIncoming = await this.aiClient.extractOrderSpecification(message);

    // Normalisasi terbatas sebelum merge deterministik.
    const normalizedIncoming = RawOrderSpecificationSchema.parse(
      normalizeSpecificationRecord(rawIncoming)
    );
    const normalizedCurrent = currentSpecification
      ? RawOrderSpecificationSchema.parse(
          normalizeSpecificationRecord(currentSpecification)
        )
      : undefined;

    const mergedSpecification = mergeOrderSpecifications(
      normalizedCurrent,
      normalizedIncoming
    );

    // Backend menghitung missingFields dan status dari hasil spesifikasi yang sudah digabung.
    const evaluation = evaluateOrderSpecification(mergedSpecification);

    return {
      specification: mergedSpecification,
      missingFields: evaluation.missingFields,
      status: evaluation.status,
    };
  }
}
