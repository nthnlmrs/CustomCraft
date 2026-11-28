import type {
  CustomizationMethod,
  LogoPosition,
  Material,
  OrderSpecificationField,
} from "./catalog.js";
import type { ConfirmedOrderSpecification, RawOrderSpecification } from "./schemas.js";

export type SpecificationStatus = "incomplete" | "ready";

export interface ValidationIssue {
  field: string;
  message: string;
}

export interface HealthResponse {
  status: "ok";
}

export interface CatalogResponse {
  materials: readonly Material[];
  customizationMethods: readonly CustomizationMethod[];
  logoPositions: readonly LogoPosition[];
  minimumQuantity: number;
  maximumQuantity: number;
  maximumLogoWidthCm: number;
  simulatedPricingNotice: string;
}

export interface ExtractResponse {
  specification: RawOrderSpecification;
  missingFields: OrderSpecificationField[];
  status: SpecificationStatus;
}

export interface Quotation {
  quantity: number;
  materialCostPerUnit: number;
  productionCostPerUnit: number;
  customizationCostPerUnit: number;
  overheadCostPerUnit: number;
  setupCost: number;
  subtotalBeforeDiscount: number;
  discountRate: number;
  discountAmount: number;
  marginRate: number;
  marginAmount: number;
  grandTotal: number;
  pricePerUnit: number;
}

export interface QuoteResponse {
  specification: ConfirmedOrderSpecification;
  quotation: Quotation;
}

export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "INCOMPLETE_SPECIFICATION"
  | "PAYLOAD_TOO_LARGE"
  | "NOT_FOUND"
  | "AI_CONFIGURATION_ERROR"
  | "AI_CONNECTION_ERROR"
  | "AI_AUTHENTICATION_ERROR"
  | "AI_RATE_LIMIT_ERROR"
  | "AI_MODEL_NOT_FOUND"
  | "AI_TIMEOUT_ERROR"
  | "AI_INVALID_RESPONSE"
  | "AI_PROVIDER_ERROR"
  | "INTERNAL_SERVER_ERROR";

export interface ApiErrorPayload {
  error: {
    code: ApiErrorCode;
    message: string;
    missingFields?: OrderSpecificationField[];
    validationIssues?: ValidationIssue[];
  };
  requestId?: string;
}
