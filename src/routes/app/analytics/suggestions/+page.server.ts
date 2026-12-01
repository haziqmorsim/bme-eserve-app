import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

import { STAFF_ROLES as STAFF } from '$lib/roles';
import { partClassKey, predictParts } from '$lib/server/ml';

type PartRef = { id: string; part_number: string; name: string; boiler_code: string | null; class_key: string };

const MAX_GUESSES = 100;

export const load: PageServerLoad = async ({ parent, locals: { supabase } }) => {
    const { profile } = await parent();
    if (!profile || !STAFF.has(profile.role)) throw error(403, 'Forbidden');

    const [suggestionRes, partsRes, componentRes, boilerRes] = await Promise.all([
        supabase
            .from('part_suggestions')
            .select('id, query_text, boiler_code, channel, retrieved, suggested_part_id, suggested_part_number, reasoning, model_confidence, outcome, outcome_source, actual_part_id, staff_note, created_at, outcome_at')
            .order('created_at', { ascending: false })
            .limit(300),
        supabase
            .from('parts')
            .select('id, part_number, name, component_id')
            .order('part_number', { ascending: true }),
        supabase.from('components').select('id, boiler_id'),
        supabase.from('boilers').select('id, code')
    ]);

    const boilerCode = new Map<string, string>((boilerRes.data ?? []).map((b: any) => [b.id, b.code]));
    const componentBoiler = new Map<string, string>(
        (componentRes.data ?? []).map((c: any) => [c.id, c.boiler_id])
    );

    const parts: PartRef[] = (partsRes.data ?? []).map((p: any) => ({
        id: p.id,
        part_number: p.part_number,
        name: p.name,
        boiler_code: boilerCode.get(componentBoiler.get(p.component_id) ?? '') ?? null,
        class_key: partClassKey(p.part_number, p.name)
    }));
    const partById = new Map<string, PartRef>(parts.map((p) => [p.id, p]));

    const partsByClass = new Map<string, PartRef[]>();
    for (const p of parts) {
        const list = partsByClass.get(p.class_key) ?? [];
        list.push(p);
        partsByClass.set(p.class_key, list);
    }
    const partFor = (classKey: string, boiler: string | null): PartRef | null => {
        const copies = partsByClass.get(classKey) ?? [];
        return copies.find((p) => boiler && p.boiler_code === boiler) ?? copies[0] ?? null;
    };

    const suggestions: any[] = suggestionRes.data ?? [];

    const toGuess = suggestions.filter((s) => s.outcome === 'pending').slice(0, MAX_GUESSES);
    const predicted = await predictParts(toGuess.map((s) => s.query_text ?? ''), 3);
    const guessById = new Map<string, any>();
    if (predicted) {
        toGuess.forEach((s, i) => {
            const top = predicted.predictions[i]?.[0];
            if (!top) return;
            const part = partFor(top.class_key, s.boiler_code ?? null);
            const suggested = s.suggested_part_id ? partById.get(s.suggested_part_id) : null;
            guessById.set(s.id, {
                part_id: part?.id ?? null,
                part_number: top.part_number ?? part?.part_number ?? null,
                name: top.name,
                probability: top.probability,
                agrees: suggested ? suggested.class_key === top.class_key : null,
                alternatives: (predicted.predictions[i] ?? []).slice(1).map((g) => ({
                    part_number: g.part_number,
                    name: g.name,
                    probability: g.probability
                }))
            });
        });
    }

    const rows = suggestions.map((s: any) => {
        const actual = s.actual_part_id ? partById.get(s.actual_part_id) : null;
        const needsReview = s.outcome === 'pending' || s.outcome_source !== 'staff';
        return {
            ...s,
            actual_part_number: actual?.part_number ?? null,
            actual_part_name: actual?.name ?? null,
            needsReview,
            modelGuess: guessById.get(s.id) ?? null
        };
    });

    const counts = {
        pending: rows.filter((r: any) => r.outcome === 'pending').length,
        reviewed: rows.filter((r: any) => r.outcome_source === 'staff').length,
        total: rows.length
    };

    const guesses = [...guessById.values()];
    const modelSummary = predicted
        ? {
            ...predicted.model,
            guessed: guesses.length,
            agrees: guesses.filter((g) => g.agrees === true).length,
            differs: guesses.filter((g) => g.agrees === false).length
        }
        : null;

    return {
        rows,
        parts,
        counts,
        model: modelSummary,
        title: "Suggestion Reviews"
    };
}