import { useState } from 'react';
import { Card } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Badge } from '../ui/badge';
import { Clock, Mail, Phone, MessageSquare, FileText, CheckCircle, Circle, Plus, Calendar, Trash2 } from 'lucide-react';

const activityErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'Unexpected error';
import { useActivities } from '../../hooks/useActivities';
import { toast } from 'sonner';
import type { Activity } from '../../lib/supabase';

interface ActivityTimelineProps {
  entityType: string;
  entityId: string;
  entityName?: string;
}

const activityTypeConfig = {
  email_sent: { icon: Mail, label: 'Email Sent', color: 'bg-blue-100 text-blue-800' },
  call_made: { icon: Phone, label: 'Call Made', color: 'bg-green-100 text-green-800' },
  note_added: { icon: MessageSquare, label: 'Note', color: 'bg-gray-100 text-gray-800' },
  status_changed: { icon: FileText, label: 'Status Changed', color: 'bg-purple-100 text-purple-800' },
  property_viewed: { icon: FileText, label: 'Property Viewed', color: 'bg-yellow-100 text-yellow-800' },
  booking_made: { icon: Calendar, label: 'Booking Made', color: 'bg-green-100 text-green-800' },
  meeting_scheduled: { icon: Calendar, label: 'Meeting Scheduled', color: 'bg-orange-100 text-orange-800' },
};

const directionConfig = {
  inbound: { label: 'Inbound', color: 'bg-blue-50 text-blue-700' },
  outbound: { label: 'Outbound', color: 'bg-green-50 text-green-700' },
  internal: { label: 'Internal', color: 'bg-gray-50 text-gray-700' },
};

export function ActivityTimeline({ entityType, entityId, entityName }: ActivityTimelineProps) {
  const [showForm, setShowForm] = useState(false);
  const [filterType, setFilterType] = useState<string>('all');

  const { activities, loading, error, createActivity, updateActivity, deleteActivity, completeActivity } =
    useActivities(entityType, entityId);

  const filteredActivities = activities.filter(activity => {
    if (filterType === 'all') return true;
    if (filterType === 'followup') return activity.is_follow_up_required && !activity.is_completed;
    if (filterType === 'completed') return activity.is_completed;
    if (filterType === 'pending') return !activity.is_completed;
    return activity.activity_type === filterType;
  });

  const handleCreateActivity = async (formData: ActivityFormData) => {
    try {
      await createActivity({
        entity_type: entityType as Activity['entity_type'],
        entity_id: entityId,
        activity_type: formData.activity_type as Activity['activity_type'],
        activity_date: new Date().toISOString(),
        subject: formData.subject,
        description: formData.description,
        notes: formData.notes,
        direction: formData.direction as NonNullable<Activity['direction']> | undefined,
        duration_minutes: formData.duration_minutes,
        is_follow_up_required: formData.is_follow_up_required || false,
        follow_up_date: formData.follow_up_date ? new Date(formData.follow_up_date).toISOString() : undefined,
        is_completed: false,
      });

      setShowForm(false);
      toast.success('Activity added successfully.');
    } catch (error: unknown) {
      toast.error(`Failed to add activity: ${activityErrorMessage(error)}`);
    }
  };

  const handleToggleComplete = async (activity: Activity) => {
    try {
      if (activity.is_completed) {
        await updateActivity(activity.id, { is_completed: false, completed_at: null });
      } else {
        await completeActivity(activity.id);
      }
      toast.success(activity.is_completed ? 'Activity marked as pending' : 'Activity marked as completed');
    } catch (error: unknown) {
      toast.error(`Failed to update activity: ${activityErrorMessage(error)}`);
    }
  };

  const handleDelete = async (activity: Activity) => {
    if (!window.confirm('Are you sure you want to delete this activity?')) {
      return;
    }

    try {
      await deleteActivity(activity.id);
      toast.success('Activity deleted successfully.');
    } catch (error: unknown) {
      toast.error(`Failed to delete activity: ${activityErrorMessage(error)}`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <Card>
        <div className="p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-xl font-semibold text-gray-900 flex items-center gap-2">
                <Clock className="h-5 w-5 text-gray-400" />
                Activity Timeline
              </h2>
              {entityName && (
                <p className="text-sm text-gray-600 mt-1">{entityName}</p>
              )}
            </div>
            <Button onClick={() => setShowForm(true)} className="restnest-button">
              <Plus className="h-4 w-4 mr-2" />
              Add Activity
            </Button>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap gap-2">
            <Button
              variant={filterType === 'all' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setFilterType('all')}
            >
              All ({activities.length})
            </Button>
            <Button
              variant={filterType === 'followup' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setFilterType('followup')}
            >
              Follow-ups ({activities.filter(a => a.is_follow_up_required && !a.is_completed).length})
            </Button>
            <Button
              variant={filterType === 'pending' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setFilterType('pending')}
            >
              Pending ({activities.filter(a => !a.is_completed).length})
            </Button>
            <Button
              variant={filterType === 'completed' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setFilterType('completed')}
            >
              Completed ({activities.filter(a => a.is_completed).length})
            </Button>
          </div>
        </div>
      </Card>

      {/* Activity Form */}
      {showForm && (
        <Card>
          <div className="p-6">
            <h3 className="text-lg font-semibold mb-4">Add New Activity</h3>
            <ActivityForm onSubmit={handleCreateActivity} onCancel={() => setShowForm(false)} />
          </div>
        </Card>
      )}

      {/* Activities List */}
      {loading ? (
        <Card>
          <div className="p-12 text-center">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-restnest-gold mr-2"></div>
            <span className="text-gray-600">Loading activities...</span>
          </div>
        </Card>
      ) : error ? (
        <Card>
          <div className="p-6">
            <p className="text-red-600">Error: {error}</p>
          </div>
        </Card>
      ) : filteredActivities.length === 0 ? (
        <Card>
          <div className="p-12 text-center">
            <Clock className="h-16 w-16 mx-auto text-gray-300 mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No activities found</h3>
            <p className="text-gray-600">
              {filterType !== 'all'
                ? 'Try adjusting your filters.'
                : 'Start tracking interactions by adding an activity.'}
            </p>
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredActivities.map((activity) => {
            const config = activityTypeConfig[activity.activity_type as keyof typeof activityTypeConfig] || {
              icon: FileText,
              label: activity.activity_type,
              color: 'bg-gray-100 text-gray-800'
            };
            const Icon = config.icon;

            return (
              <Card key={activity.id} className={`hover:shadow-md transition-shadow ${activity.is_completed ? 'opacity-60' : ''}`}>
                <div className="p-6">
                  <div className="flex items-start gap-4">
                    {/* Icon */}
                    <div className={`p-3 rounded-full ${config.color} flex-shrink-0`}>
                      <Icon className="h-5 w-5" />
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-4 mb-2">
                        <div>
                          <h4 className="font-semibold text-gray-900">{config.label}</h4>
                          {activity.subject && (
                            <p className="text-sm font-medium text-gray-700">{activity.subject}</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          {activity.direction && (
                            <Badge className={directionConfig[activity.direction as keyof typeof directionConfig]?.color} variant="outline">
                              {directionConfig[activity.direction as keyof typeof directionConfig]?.label}
                            </Badge>
                          )}
                          {activity.is_follow_up_required && !activity.is_completed && (
                            <Badge className="bg-orange-100 text-orange-800" variant="outline">
                              Follow-up
                            </Badge>
                          )}
                          {activity.is_completed && (
                            <Badge className="bg-green-100 text-green-800" variant="outline">
                              <CheckCircle className="h-3 w-3 mr-1" />
                              Done
                            </Badge>
                          )}
                        </div>
                      </div>

                      {activity.description && (
                        <p className="text-sm text-gray-600 mb-2">{activity.description}</p>
                      )}

                      {activity.notes && (
                        <p className="text-sm text-gray-500 italic mb-2">"{activity.notes}"</p>
                      )}

                      <div className="flex items-center gap-4 text-xs text-gray-500">
                        <span>{new Date(activity.activity_date).toLocaleString()}</span>
                        {activity.duration_minutes && (
                          <span>• {activity.duration_minutes} min</span>
                        )}
                        {activity.follow_up_date && !activity.is_completed && (
                          <span className="text-orange-600">
                            • Follow-up: {new Date(activity.follow_up_date).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex flex-col gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleToggleComplete(activity)}
                        title={activity.is_completed ? 'Mark as pending' : 'Mark as completed'}
                      >
                        {activity.is_completed ? (
                          <Circle className="h-4 w-4" />
                        ) : (
                          <CheckCircle className="h-4 w-4" />
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDelete(activity)}
                        title="Delete"
                      >
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </Button>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface ActivityFormData {
  activity_type: string;
  subject?: string;
  description?: string;
  notes?: string;
  direction?: string;
  duration_minutes?: number;
  is_follow_up_required?: boolean;
  follow_up_date?: string;
}

interface ActivityFormProps {
  onSubmit: (data: ActivityFormData) => void;
  onCancel: () => void;
}

function ActivityForm({ onSubmit, onCancel }: ActivityFormProps) {
  const [activityType, setActivityType] = useState('note_added');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [direction, setDirection] = useState<string>('');
  const [duration, setDuration] = useState('');
  const [isFollowUp, setIsFollowUp] = useState(false);
  const [followUpDate, setFollowUpDate] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit({
      activity_type: activityType,
      subject: subject || undefined,
      description: description || undefined,
      notes: notes || undefined,
      direction: direction || undefined,
      duration_minutes: duration ? parseInt(duration) : undefined,
      is_follow_up_required: isFollowUp,
      follow_up_date: followUpDate || undefined,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Activity Type</label>
          <Select value={activityType} onValueChange={setActivityType}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(activityTypeConfig).map(([key, { label }]) => (
                <SelectItem key={key} value={key}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Direction</label>
          <Select value={direction || "none"} onValueChange={(value) => setDirection(value === "none" ? "" : value)}>
            <SelectTrigger>
              <SelectValue placeholder="Optional" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">None</SelectItem>
              <SelectItem value="inbound">Inbound</SelectItem>
              <SelectItem value="outbound">Outbound</SelectItem>
              <SelectItem value="internal">Internal</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Subject</label>
        <Input
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Brief subject line"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
        <Textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Detailed description of the activity"
          rows={3}
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Private Notes</label>
        <Textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Internal notes (optional)"
          rows={2}
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Duration (minutes)</label>
          <Input
            type="number"
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            placeholder="Optional"
          />
        </div>

        <div className="flex items-center gap-2 pt-6">
          <input
            type="checkbox"
            id="followUp"
            checked={isFollowUp}
            onChange={(e) => setIsFollowUp(e.target.checked)}
            className="rounded"
          />
          <label htmlFor="followUp" className="text-sm font-medium text-gray-700">
            Requires Follow-up
          </label>
        </div>
      </div>

      {isFollowUp && (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Follow-up Date</label>
          <Input
            type="date"
            value={followUpDate}
            onChange={(e) => setFollowUpDate(e.target.value)}
          />
        </div>
      )}

      <div className="flex justify-end gap-3 pt-4">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" className="restnest-button">
          Add Activity
        </Button>
      </div>
    </form>
  );
}

export default ActivityTimeline;
