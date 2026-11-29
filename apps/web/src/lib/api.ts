import type {
  ApiErrorPayload,
  CatalogResponse,
  ExtractResponse,
  OrderSpecificationField,
  QuoteResponse,
  RawOrderSpecification,
  ValidationIssue,
} from "@customcraft/shared";

const DEFAULT_API_URL = "http://localhost:3001";

function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  const base = configured && configured.length > 0 ? configured : DEFAULT_API_URL;
  return base.replace(/\/+$/, "");
}

export class FrontendApiError extends Error {
  public readonly code: string;
  public readonly missingFields: OrderSpecificationField[];
  public readonly validationIssues: ValidationIssue[];

  constructor(
    message: string,
    code = "NETWORK_ERROR",
    missingFields: OrderSpecificationField[] = [],
    validationIssues: ValidationIssue[] = []
  ) {
    super(message);
    this.name = "FrontendApiError";
    this.code = code;
    this.missingFields = missingFields;
    this.validationIssues = validationIssues;
  }
}

async function parseErrorResponse(response: Response): Promise<FrontendApiError> {
  try {
    const payload = (await response.json()) as Partial<ApiErrorPayload>;
    if (payload.error && typeof payload.error.message === "string") {
      return new FrontendApiError(
        payload.error.message,
        payload.error.code ?? "API_ERROR",
        payload.error.missingFields ?? [],
        payload.error.validationIssues ?? []
      );
    }
  } catch {
    // Abaikan kegagalan parse JSON pada error non-standar
  }

  return new FrontendApiError(
    `Permintaan ke server gagal (HTTP ${response.status}).`,
    "API_ERROR"
  );
}

export async function fetchCatalog(): Promise<CatalogResponse> {
  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}/api/catalog`, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
  } catch {
    throw new FrontendApiError("Tidak dapat menghubungi server backend CustomCraft.");
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as CatalogResponse;
}

export async function requestOrderExtraction(
  message: string,
  currentSpecification?: RawOrderSpecification
): Promise<ExtractResponse> {
  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}/api/extract`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(
        currentSpecification ? { message, currentSpecification } : { message }
      ),
    });
  } catch {
    throw new FrontendApiError(
      "Tidak dapat menghubungi server backend CustomCraft. Pastikan backend sedang berjalan."
    );
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as ExtractResponse;
}

export interface QuoteCaptureMetadata {
  sourceTurns?: string[];
  aiInitialSpecification?: RawOrderSpecification;
}

export async function requestOrderQuotation(
  specification: Record<string, unknown>,
  captureMetadata?: QuoteCaptureMetadata
): Promise<QuoteResponse> {
  let response: Response;
  const requestBody: Record<string, unknown> = { specification };
  if (captureMetadata?.sourceTurns && captureMetadata.sourceTurns.length > 0) {
    requestBody.sourceTurns = captureMetadata.sourceTurns;
  }
  if (captureMetadata?.aiInitialSpecification) {
    requestBody.aiInitialSpecification = captureMetadata.aiInitialSpecification;
  }

  try {
    response = await fetch(`${getApiBaseUrl()}/api/quote`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(requestBody),
    });
  } catch {
    throw new FrontendApiError(
      "Tidak dapat menghubungi server backend CustomCraft. Pastikan backend sedang berjalan."
    );
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as QuoteResponse;
}
