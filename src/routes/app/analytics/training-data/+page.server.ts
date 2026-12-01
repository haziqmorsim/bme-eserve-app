import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";

import { STAFF_ROLES as STAFF } from '$lib/roles';
import { mlConfigured } from '$lib/server/ml';

const LABELS_PER_CLASS_TARGET = 50;

const MIN_LABELS = 30;
const MIN_CLASSES = 2;
const MIN_CHAT_LABELS_FOR_COMPARISON = 50;

export const load: PageServerLoad = async ({ parent, locals: { supabase } }) => {
    const { profile } = await parent();
    if (!profile || !STAFF.has(profile.role)) throw error(403, 'Forbidden');

    const [statsRes, calibRes, coverageRes, runsRes, jobRes] = await Promise.all([
        supabase
            .from('training_label_stats')
            .select('*')
            .single(),
        supabase
            .from('training_confidence_calibration')
            .select('*'),
        supabase
            .from('training_class_coverage')
            .select('class_key, part_number, name, boiler_copies, chat_labels, enquiry_labels, text_labels, service_intervals')
            .order('text_labels', { ascending: false }),
        supabase
            .from('ml_model_runs')
            .select('id, model_version, status, promoted, n_train, n_test, n_classes, metrics, notes, error, triggered_by, started_at, finished_at')
            .eq('model_key', 'part_classifier')
            .order('started_at', { ascending: false })
            .limit(10),
        supabase
            .from('jobs')
            .select('id')
            .eq('job_type', 'train_part_classifier')
            .in('status', ['queued', 'running'])
            .limit(1)
    ]);

    const s: any = statsRes.data ?? {};
    const coverage: any[] = (coverageRes.data ?? []).map((c: any) => ({
        ...c,
        chat_labels: Number(c.chat_labels ?? 0),
        enquiry_labels: Number(c.enquiry_labels ?? 0),
        text_labels: Number(c.text_labels ?? 0),
        boiler_copies: Number(c.boiler_copies ?? 0)
    }));

    const baselineResolved = Number(s.baseline_resolved ?? 0);
    const baselineCorrect = Number(s.baseline_correct ?? 0);
    const baselineAccuracy = baselineResolved > 0 ? Math.round((baselineCorrect / baselineResolved) * 1000) / 10 : null;

    const classesTotal = coverage.length;
    const labelledClasses = coverage.filter((c) => c.text_labels > 0).length;
    const readyClasses = coverage.filter((c) => c.text_labels >= LABELS_PER_CLASS_TARGET).length;
    const fivePlus = coverage.filter((c) => c.text_labels >= 5).length;
    const topClasses = coverage.filter((c) => c.text_labels > 0).slice(0, 12);

    const labelsFromChat = Number(s.labels_from_chat ?? 0);
    const labelsFromEnquiries = Number(s.labels_from_enquiries ?? 0);
    const totalLabels = labelsFromChat + labelsFromEnquiries;

    const runs = runsRes.data ?? [];
    const live = runs.find((r: any) => r.promoted) ?? null;

    return {
        stats: {
            suggestionsTotal: Number(s.suggestions_total ?? 0),
            suggestionsPending: Number(s.suggestions_pending ?? 0),
            labelsFromChat,
            enquiriesTotal: Number(s.enquiries_total ?? 0),
            enquiriesUntagged: Number(s.enquiries_untagged ?? 0),
            labelsFromEnquiries,
            serviceRecords: Number(s.service_records_total ?? 0),
            serviceIntervals: Number(s.service_intervals_total ?? 0),
            partsTotal: Number(s.parts_total ?? 0),
        },
        baseline: {
            accuracy: baselineAccuracy,
            correct: baselineCorrect,
            resolved: baselineResolved
        },
        calibration: calibRes.data ?? [],
        coverage: {
            classesTotal,
            labelledClasses,
            readyClasses,
            fivePlus,
            topClasses,
            target: LABELS_PER_CLASS_TARGET
        },
        readiness: [
            {
                label: `At least ${MIN_LABELS} verified labels`,
                done: totalLabels >= MIN_LABELS,
                detail: `${totalLabels} so far`
            },
            {
                label: `Labels on at least ${MIN_CLASSES} different parts`,
                done: labelledClasses >= MIN_CLASSES,
                detail: `${labelledClasses} parts`
            },
            {
                label: `About ${MIN_CHAT_LABELS_FOR_COMPARISON} reviewed chat suggestions, to compare against the assistant`,
                done: labelsFromChat >= MIN_CHAT_LABELS_FOR_COMPARISON,
                detail: `${labelsFromChat} so far`
            }
        ],
        model: {
            configured: mlConfigured(),
            live,
            runs,
            training: (jobRes.data ?? []).length > 0,
            canRun: profile.role !== 'developer'
        },
        title: "Training Data"
    };
};