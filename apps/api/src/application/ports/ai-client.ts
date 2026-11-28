import type { RawOrderSpecification } from "@customcraft/shared";

export interface AIClient {
  extractOrderSpecification(message: string): Promise<RawOrderSpecification>;
}
