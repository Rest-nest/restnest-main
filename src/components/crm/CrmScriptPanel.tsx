// Stage script + FAQ panel. Renders the pipeline stage's script, action list,
// and FAQ accordion. Read-only — the agent follows the script during the call
// or visit; nothing here writes to the database.

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { MessageSquare, HelpCircle } from 'lucide-react';
import type { PipelineStage } from '@/lib/crm/steps';

interface CrmScriptPanelProps {
  stage: PipelineStage;
}

export function CrmScriptPanel({ stage }: CrmScriptPanelProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <MessageSquare className="h-5 w-5 text-restnest-gold" />
          {stage.scriptLabel}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Script */}
        <div className="rounded-lg bg-gray-50 p-4">
          <p className="text-sm leading-relaxed text-gray-700 whitespace-pre-line">{stage.script}</p>
        </div>

        {/* Actions */}
        {stage.actions.length > 0 && (
          <div>
            <h4 className="text-sm font-semibold text-gray-900 mb-2">What to do</h4>
            <ul className="space-y-2">
              {stage.actions.map((action, index) => (
                <li key={index} className="flex items-start gap-2 text-sm text-gray-600">
                  <span className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-gray-100 text-xs font-medium text-gray-500">
                    {index + 1}
                  </span>
                  <span className="whitespace-pre-line">{action}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Done criteria */}
        <div className="rounded-lg border border-green-200 bg-green-50 p-3">
          <p className="text-xs font-medium text-green-800">Done when</p>
          <p className="text-sm text-green-700 mt-1">{stage.done}</p>
        </div>

        {/* FAQ */}
        {stage.faq.length > 0 && (
          <div>
            <h4 className="text-sm font-semibold text-gray-900 mb-2 flex items-center gap-1.5">
              <HelpCircle className="h-4 w-4 text-gray-400" />
              Frequently asked
            </h4>
            <Accordion type="single" collapsible className="w-full">
              {stage.faq.map((item, index) => (
                <AccordionItem key={index} value={`faq-${index}`}>
                  <AccordionTrigger className="text-sm text-left">{item.q}</AccordionTrigger>
                  <AccordionContent className="text-sm text-gray-600">{item.a}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        )}
      </CardContent>
    </Card>
  );
}