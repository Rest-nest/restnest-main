import { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Eye, Users, MousePointerClick, RefreshCw, ShieldCheck, AlertCircle } from 'lucide-react';
import { useFirstPartyAnalytics } from '@/hooks/useFirstPartyAnalytics';

const formatNumber = (value: number) => new Intl.NumberFormat('en-US').format(Math.round(value || 0));

function StatusBadge({ status }: { status: string }) {
  const variant = status === 'healthy' || status === 'configured'
    ? 'default'
    : status === 'error' ? 'destructive' : 'secondary';
  return <Badge variant={variant}>{status.replace('_', ' ')}</Badge>;
}

export function FirstPartyAnalyticsPanel() {
  const { data, loading, error, busy, refresh } = useFirstPartyAnalytics(30);
  const integrations = useMemo(() => data?.integrations || [], [data?.integrations]);
  const unavailable = useMemo(() => data?.meta?.unavailable || [], [data?.meta?.unavailable]);
  const eventsUnavailable = unavailable.includes('analytics_events');

  return (
    <div className="space-y-6">
      <Card className="bg-slate-50 border-slate-200">
        <CardContent className="pt-6">
          <div className="flex gap-3">
            <ShieldCheck className="h-6 w-6 text-slate-700 shrink-0" />
            <div>
              <h3 className="font-semibold text-slate-900">First-party activity</h3>
              <p className="text-sm text-slate-600 mt-1">
                These totals are counted from the rows this site already records in its own database. GA4,
                Search Console and Meta figures are shown only under their own provider label and are never
                added to a first-party number. Anything this deployment does not collect is listed as
                unavailable below rather than shown as zero, because zero reads like a quiet week.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {error && (
        <Card className="border-red-200 bg-red-50">
          <CardContent className="pt-6 flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
            <p className="text-sm text-red-700">{error}</p>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-gray-600">First-party events</CardTitle>
            <MousePointerClick className="h-4 w-4 text-gray-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{loading || !data || eventsUnavailable ? '-' : formatNumber(data.firstParty.events || 0)}</div>
            <p className="text-xs text-gray-500 mt-1">
              {eventsUnavailable ? 'Event data unavailable' : `Last ${data?.meta?.window_days || 30} days`}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-gray-600">Unique visitors</CardTitle>
            <Users className="h-4 w-4 text-gray-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{loading || !data ? '-' : formatNumber(data.firstParty.uniqueVisitors || 0)}</div>
            <p className="text-xs text-gray-500 mt-1">Distinct first-party visitor ids</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-gray-600">Page views</CardTitle>
            <Eye className="h-4 w-4 text-gray-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{loading || !data ? '-' : formatNumber(data.firstParty.pageViews || 0)}</div>
            <p className="text-xs text-gray-500 mt-1">Recorded by the public site</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Top events</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {(data?.firstParty.topEvents || []).length === 0 && (
              <p className="text-sm text-gray-500">
                {eventsUnavailable
                  ? 'Not available: this deployment has no event table to read.'
                  : 'No first-party events recorded yet.'}
              </p>
            )}
            {data?.firstParty.topEvents.map((item) => (
              <div key={item.key} className="flex justify-between text-sm">
                <span className="font-mono text-xs">{item.key}</span>
                <span>{formatNumber(item.value)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Top pages</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {(data?.firstParty.topPages || []).length === 0 && (
              <p className="text-sm text-gray-500">No page views recorded yet.</p>
            )}
            {data?.firstParty.topPages.map((item) => (
              <div key={item.key} className="flex justify-between text-sm gap-4">
                <span className="truncate">{item.key}</span>
                <span>{formatNumber(item.value)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <CardTitle>Traffic sources</CardTitle>
          <Button variant="outline" size="sm" onClick={() => void refresh()} disabled={busy !== null}>
            <RefreshCw className={`h-4 w-4 mr-2 ${busy === 'refresh' ? 'animate-spin' : ''}`} />
            Reload
          </Button>
        </CardHeader>
        <CardContent className="space-y-2">
          {(data?.firstParty.sources || []).length === 0 && (
            <p className="text-sm text-gray-500">
              {loading ? 'Loading…' : 'No referrer host has more than its own share yet.'}
            </p>
          )}
          {data?.firstParty.sources.map((item) => (
            <div key={item.key} className="flex justify-between text-sm">
              <span className="font-mono text-xs">{item.key}</span>
              <span>{formatNumber(item.value)}</span>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Integrations</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {integrations.length === 0 && (
            <p className="text-sm text-gray-500">
              {unavailable.includes('analytics_integrations')
                ? 'Not available: this database has no integrations table, so no provider is registered here.'
                : 'No integrations registered yet. A provider row appears once it is configured.'}
            </p>
          )}
          {integrations.map((integration) => (
            <div key={integration.provider} className="flex items-center justify-between border rounded-lg p-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-medium uppercase text-sm">{integration.provider}</span>
                  <StatusBadge status={integration.status} />
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  {integration.last_success_at
                    ? `Last success: ${new Date(integration.last_success_at).toLocaleString()}`
                    : 'No successful sync recorded'}
                  {integration.last_error ? ` · ${integration.last_error}` : ''}
                </p>
              </div>
            </div>
          ))}
          <p className="text-xs text-gray-500">
            A missing credential reports as not configured. No metric is invented, estimated or backfilled.
          </p>
        </CardContent>
      </Card>

      {(data?.thirdParty.metrics || []).length > 0 && (
        <Card>
          <CardHeader><CardTitle>Third-party metrics (provider-labelled)</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            <p className="text-xs text-gray-500">{data?.thirdParty.note}</p>
            {data?.thirdParty.metrics.map((metric, index) => (
              <div key={`${metric.provider}-${metric.name}-${index}`} className="flex justify-between text-sm">
                <span className="font-mono text-xs truncate">{metric.name}</span>
                <span>{formatNumber(metric.value)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
