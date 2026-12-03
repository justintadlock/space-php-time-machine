// GET /api/mission → { eras, stageCount }: what the briefing screen needs, without any answers.
import { ERAS, STAGES } from "../_lib/stages.js";
import { json } from "../_lib/db.js";

export async function GET() {
  return json({ eras: ERAS, stageCount: STAGES.length });
}
