import fs from "node:fs/promises";
import path from "node:path";
import type {
  ConfirmedOrderSpecification,
  RawOrderSpecification,
} from "@customcraft/shared";
import { ORDER_SPECIFICATION_FIELDS } from "@customcraft/shared";

export interface CapturedDatasetEntry {
  id: string;
  category: "captured";
  turns: string[];
  expectedSpecification: ConfirmedOrderSpecification;
  wasCorrectedByUser: boolean;
  capturedAt: string;
}

export interface CaptureConfirmedOrderInput {
  sourceTurns?: string[];
  aiInitialSpecification?: RawOrderSpecification;
  confirmedSpecification: ConfirmedOrderSpecification;
}

export interface DatasetCaptureServiceOptions {
  enabled: boolean;
  filePath: string;
}

function areSpecsIdentical(
  aiSpec: RawOrderSpecification | undefined,
  confirmed: ConfirmedOrderSpecification
): boolean {
  if (!aiSpec) {
    return false;
  }

  for (const field of ORDER_SPECIFICATION_FIELDS) {
    const aiVal = aiSpec[field];
    const confVal = confirmed[field];
    if (aiVal === null || aiVal === undefined) {
      return false;
    }
    if (field === "color") {
      if (String(aiVal).trim() !== String(confVal).trim()) {
        return false;
      }
    } else if (aiVal !== confVal) {
      return false;
    }
  }

  return true;
}

function isSameCapturedExample(
  existing: CapturedDatasetEntry,
  turns: string[],
  confirmed: ConfirmedOrderSpecification
): boolean {
  if (existing.turns.length !== turns.length) {
    return false;
  }

  for (let i = 0; i < turns.length; i += 1) {
    if (existing.turns[i] !== turns[i]) {
      return false;
    }
  }

  return areSpecsIdentical(existing.expectedSpecification, confirmed);
}

function computeNextCaptureId(entries: readonly CapturedDatasetEntry[]): string {
  let maxNumber = 0;
  for (const entry of entries) {
    const match = /^cap-(\d+)$/.exec(entry.id);
    if (match?.[1]) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxNumber) {
        maxNumber = parsed;
      }
    }
  }
  return `cap-${String(maxNumber + 1).padStart(3, "0")}`;
}

export class DatasetCaptureService {
  private readonly enabled: boolean;
  private readonly filePath: string;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(options: DatasetCaptureServiceOptions) {
    this.enabled = options.enabled;
    this.filePath = options.filePath;
  }

  async captureConfirmedOrder(
    input: CaptureConfirmedOrderInput
  ): Promise<CapturedDatasetEntry | null> {
    if (!this.enabled) {
      return null;
    }

    const sanitizedTurns = (input.sourceTurns ?? [])
      .map((turn) => turn.trim())
      .filter((turn) => turn.length > 0);

    if (sanitizedTurns.length === 0) {
      return null;
    }

    let capturedResult: CapturedDatasetEntry | null = null;

    const task = this.writeQueue.then(async () => {
      const entries = await this.readOrInitializeDataset();

      const duplicate = entries.some((entry) =>
        isSameCapturedExample(entry, sanitizedTurns, input.confirmedSpecification)
      );
      if (duplicate) {
        capturedResult = null;
        return;
      }

      const wasCorrectedByUser = !areSpecsIdentical(
        input.aiInitialSpecification,
        input.confirmedSpecification
      );

      const newEntry: CapturedDatasetEntry = {
        id: computeNextCaptureId(entries),
        category: "captured",
        turns: sanitizedTurns,
        expectedSpecification: input.confirmedSpecification,
        wasCorrectedByUser,
        capturedAt: new Date().toISOString(),
      };

      const updated = [...entries, newEntry];
      await fs.writeFile(
        this.filePath,
        `${JSON.stringify(updated, null, 2)}\n`,
        "utf8"
      );
      capturedResult = newEntry;
    });

    // Jaga antrian penulisan tetap hidup meskipun satu operasi gagal
    this.writeQueue = task.catch(() => undefined);
    await task;

    return capturedResult;
  }

  private async readOrInitializeDataset(): Promise<CapturedDatasetEntry[]> {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });

    try {
      const raw = await fs.readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return parsed as CapturedDatasetEntry[];
      }
    } catch (err) {
      const code = (err as NodeJS.ErrnoException | undefined)?.code;
      if (code === "ENOENT") {
        await fs.writeFile(this.filePath, "[]\n", "utf8");
        return [];
      }
      throw err;
    }

    return [];
  }
}
