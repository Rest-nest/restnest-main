// Per-stage checklist: tasks (checkboxes) + answers (text + confirm), with
// debounced autosave and a gated "Continue" that advances the pipeline stage.
//
// Autosave uses a ref-based debounce so the latest workflow is always persisted;
// Continue flushes any pending save before calling changeCrmStage. The Worker
// (or the Supabase-mode mirror) enforces the gate — if the checklist is
// incomplete, changeCrmStage throws CrmStageIncompleteError and we surface the
// missing items inline.

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { useToast } from '@/hooks/use-toast';
import {
  completionState,
  nextStageId,
  stageById,
  stageEntry,
  type PipelineStage,
  type Workflow,
  type WorkflowStageEntry,
} from '@/lib/crm/steps';
import {
  CrmRevisionConflictError,
  CrmStageIncompleteError,
  crmErrorText,
  changeCrmStage,
  saveCrmWorkflow,
} from '@/lib/crm/api';
import type { CrmClient } from '@/lib/crm/types';
import { CheckCircle2, Loader as Loader2, AlertCircle, ArrowRight } from 'lucide-react';

interface CrmChecklistProps {
  client: CrmClient;
  stage: PipelineStage;
  onClientChange: (updated: CrmClient) => void;
}

export function CrmChecklist({ client, stage, onClientChange }: CrmChecklistProps) {
  const { toast } = useToast();

  // Local editing state — the source of truth for what the agent sees.
  const [workflow, setWorkflowState] = useState<Workflow>(() => client.workflow);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [advancing, setAdvancing] = useState(false);
  const [advanceError, setAdvanceError] = useState<string | null>(null);

  // Refs for the latest values (avoid stale closures in timers / async flows).
  const workflowRef = useRef(workflow);
  const revisionRef = useRef(client.revision);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Keep refs in sync.
  useEffect(() => {
    workflowRef.current = workflow;
  }, [workflow]);
  useEffect(() => {
    revisionRef.current = client.revision;
  }, [client.revision]);

  // Cleanup timer on unmount.
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const entry = stageEntry(workflow, stage.id);
  const gate = completionState(stage, workflow);
  const nextStage = nextStageId(stage.id);
  const nextStageInfo = nextStage ? stageById(nextStage) : null;

  const doSave = useCallback(async (): Promise<boolean> => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const updated = await saveCrmWorkflow(client.id, workflowRef.current, revisionRef.current);
      revisionRef.current = updated.revision;
      onClientChange(updated);
      return true;
    } catch (error) {
      if (error instanceof CrmRevisionConflictError) {
        setSaveError('This client changed elsewhere. Reload and try again.');
      } else {
        setSaveError(crmErrorText(error));
      }
      return false;
    } finally {
      setSaving(false);
    }
  }, [client.id, onClientChange]);

  const updateEntry = useCallback(
    (patch: (current: WorkflowStageEntry) => WorkflowStageEntry) => {
      setWorkflowState((prev) => {
        const currentEntry = stageEntry(prev, stage.id);
        const next = { stages: { ...prev.stages, [stage.id]: patch(currentEntry) } };
        workflowRef.current = next;
        return next;
      });
      // Schedule debounced autosave.
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        void doSave();
      }, 800);
    },
    [stage.id, doSave],
  );

  const toggleTask = (taskId: string, done: boolean) => {
    updateEntry((current) => ({
      ...current,
      tasks: { ...current.tasks, [taskId]: { done } },
    }));
  };

  const updateAnswerValue = (answerId: string, value: string) => {
    updateEntry((current) => {
      const existing = current.answers[answerId] ?? { value: '', confirmed: false };
      return {
        ...current,
        answers: { ...current.answers, [answerId]: { ...existing, value } },
      };
    });
  };

  const toggleAnswerConfirmed = (answerId: string, confirmed: boolean) => {
    updateEntry((current) => {
      const existing = current.answers[answerId] ?? { value: '', confirmed: false };
      return {
        ...current,
        answers: { ...current.answers, [answerId]: { ...existing, confirmed } },
      };
    });
  };

  const handleContinue = async () => {
    setAdvanceError(null);
    setAdvancing(true);
    try {
      // Flush any pending autosave first.
      const ok = await doSave();
      if (!ok) {
        setAdvanceError('Save your progress before continuing.');
        return;
      }
      if (!nextStage) {
        setAdvanceError('This is the last stage.');
        return;
      }
      const updated = await changeCrmStage(client.id, nextStage);
      revisionRef.current = updated.revision;
      onClientChange(updated);
      toast({
        title: 'Stage advanced',
        description: `Moved to "${nextStageInfo?.title ?? nextStage}".`,
      });
    } catch (error) {
      if (error instanceof CrmStageIncompleteError) {
        const state = completionState(stage, workflowRef.current);
        const missing: string[] = [];
        for (const taskId of state.missingTaskIds) {
          const task = stage.tasks.find((t) => t.id === taskId);
          if (task) missing.push(task.label);
        }
        for (const answerId of state.missingAnswerIds) {
          const answer = stage.answers.find((a) => a.id === answerId);
          if (answer) missing.push(answer.label);
        }
        setAdvanceError(
          missing.length > 0
            ? `Complete before continuing: ${missing.join(', ')}`
            : 'Finish this stage\u2019s checklist before moving on.',
        );
      } else if (error instanceof CrmRevisionConflictError) {
        setAdvanceError('This client changed elsewhere. Reload and try again.');
      } else {
        setAdvanceError(crmErrorText(error));
      }
    } finally {
      setAdvancing(false);
    }
  };

  const progressValue =
    gate.tasksTotal + gate.answersTotal > 0
      ? Math.round(((gate.tasksDone + gate.answersConfirmed) / (gate.tasksTotal + gate.answersTotal)) * 100)
      : 100;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <span className="text-lg">{stage.workTitle}</span>
          {saving && (
            <span className="flex items-center gap-1.5 text-sm font-normal text-gray-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Saving…
            </span>
          )}
        </CardTitle>
        {stage.workHint && (
          <p className="text-sm text-gray-500 mt-1">{stage.workHint}</p>
        )}
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Progress */}
        {!gate.triviallyComplete && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm text-gray-600">
              <span>
                {gate.tasksDone}/{gate.tasksTotal} tasks · {gate.answersConfirmed}/{gate.answersTotal} answers
              </span>
              <span className="font-medium">{progressValue}%</span>
            </div>
            <Progress value={progressValue} className="h-2" />
          </div>
        )}

        {/* Tasks */}
        {stage.tasks.length > 0 && (
          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-gray-900">Checklist</h4>
            {stage.tasks.map((task) => {
              const done = entry.tasks?.[task.id]?.done ?? false;
              return (
                <div key={task.id} className="flex items-start gap-3">
                  <Checkbox
                    id={`task-${task.id}`}
                    checked={done}
                    onCheckedChange={(checked) => toggleTask(task.id, checked === true)}
                    className="mt-0.5"
                  />
                  <Label
                    htmlFor={`task-${task.id}`}
                    className={done ? 'text-gray-400 line-through' : 'text-gray-700 cursor-pointer'}
                  >
                    {task.label}
                    {task.required && <span className="text-red-500 ml-1">*</span>}
                  </Label>
                </div>
              );
            })}
          </div>
        )}

        {/* Answers */}
        {stage.answers.length > 0 && (
          <div className="space-y-4">
            <h4 className="text-sm font-semibold text-gray-900">Answers</h4>
            {stage.answers.map((answer) => {
              const answerEntry = entry.answers?.[answer.id];
              const value = answerEntry?.value ?? '';
              const confirmed = answerEntry?.confirmed ?? false;
              return (
                <div key={answer.id} className="space-y-2">
                  <Label htmlFor={`answer-${answer.id}`} className="text-sm text-gray-700">
                    {answer.label}
                    {answer.required && <span className="text-red-500 ml-1">*</span>}
                  </Label>
                  {answer.hint && (
                    <p className="text-xs text-gray-500">{answer.hint}</p>
                  )}
                  <Textarea
                    id={`answer-${answer.id}`}
                    value={value}
                    onChange={(e) => updateAnswerValue(answer.id, e.target.value)}
                    rows={2}
                    className="text-sm"
                    placeholder="Record what the owner told you…"
                  />
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id={`confirm-${answer.id}`}
                      checked={confirmed}
                      onCheckedChange={(checked) => toggleAnswerConfirmed(answer.id, checked === true)}
                    />
                    <Label
                      htmlFor={`confirm-${answer.id}`}
                      className="text-xs text-gray-600 cursor-pointer"
                    >
                      Confirmed
                    </Label>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Trivially complete (e.g. signed stage) */}
        {gate.triviallyComplete && (
          <div className="flex items-center gap-2 rounded-lg bg-green-50 border border-green-200 p-3">
            <CheckCircle2 className="h-5 w-5 text-green-600" />
            <span className="text-sm text-green-700">No required items — ready to continue.</span>
          </div>
        )}

        {/* Errors */}
        {saveError && (
          <div className="flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 p-3">
            <AlertCircle className="h-4 w-4 text-red-600 mt-0.5 flex-shrink-0" />
            <span className="text-sm text-red-700">{saveError}</span>
          </div>
        )}
        {advanceError && (
          <div className="flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-200 p-3">
            <AlertCircle className="h-4 w-4 text-amber-600 mt-0.5 flex-shrink-0" />
            <span className="text-sm text-amber-700">{advanceError}</span>
          </div>
        )}

        {/* Continue */}
        {nextStage && (
          <div className="flex items-center justify-between pt-2 border-t">
            <span className="text-sm text-gray-500">
              Next: <span className="font-medium text-gray-700">{nextStageInfo?.title ?? nextStage}</span>
            </span>
            <Button
              onClick={handleContinue}
              disabled={advancing || saving}
              className="bg-restnest-gold hover:bg-restnest-gold/90 text-white"
            >
              {advancing ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Advancing…
                </>
              ) : (
                <>
                  Continue
                  <ArrowRight className="h-4 w-4 ml-2" />
                </>
              )}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}