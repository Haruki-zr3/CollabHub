import React, { useMemo, useState } from 'react';
import { Button, Input, Modal, Select, Textarea } from './ui';
import { apiRequest, withUserId } from '../api';

function localDateValue() {
    const date = new Date();
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 10);
}

export default function TaskFormModal({ open, onClose, collaborations, userId, initialCollaborationId, initialStatus = 'todo', onCreated }) {
    if (!open) return null;
    return <TaskFormModalContent
      onClose={onClose}
      collaborations={collaborations}
      userId={userId}
      initialCollaborationId={initialCollaborationId}
      initialStatus={initialStatus}
      onCreated={onCreated}
    />;
}

function TaskFormModalContent({ onClose, collaborations, userId, initialCollaborationId, initialStatus, onCreated }) {
    const defaultCollaborationId = String(initialCollaborationId ?? collaborations[0]?.id ?? '');
    const initialCollaboration = collaborations.find(item => String(item.id) === defaultCollaborationId);
    const initialMembers = initialCollaboration?.members || [];
    const initialAssigneeId = initialMembers.some(member => String(member.id) === String(userId))
        ? userId
        : initialCollaboration?.lead?.id;
    const [collaborationId, setCollaborationId] = useState(defaultCollaborationId);
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [priority, setPriority] = useState('medium');
    const [status, setStatus] = useState(initialStatus);
    const [dueDate, setDueDate] = useState(localDateValue);
    const [assigneeId, setAssigneeId] = useState(initialAssigneeId == null ? '' : String(initialAssigneeId));
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');

    const selectedCollaboration = collaborations.find(item => String(item.id) === collaborationId);
    const assignees = useMemo(() => {
        if (!selectedCollaboration) return [];
        const members = [...(selectedCollaboration.members || [])];
        if (selectedCollaboration.lead && !members.some(member => String(member.id) === String(selectedCollaboration.lead.id))) {
            members.unshift(selectedCollaboration.lead);
        }
        return members;
    }, [selectedCollaboration]);

    function selectCollaboration(value) {
        setCollaborationId(value);
        const collaboration = collaborations.find(item => String(item.id) === value);
        const members = collaboration?.members || [];
        const defaultAssignee = members.some(member => String(member.id) === String(userId))
            ? userId
            : collaboration?.lead?.id;
        setAssigneeId(defaultAssignee == null ? '' : String(defaultAssignee));
    }

    async function submit(event) {
        event.preventDefault();
        if (!title.trim() || !collaborationId || !dueDate) {
            setError('Choose a collaboration and provide a title and due date.');
            return;
        }
        setSubmitting(true);
        setError('');
        try {
            await apiRequest(withUserId('/tasks', userId), {
                method: 'POST',
                body: JSON.stringify({
                    collaborationId: Number(collaborationId),
                    title: title.trim(),
                    description: description.trim(),
                    priority,
                    status,
                    dueDate,
                    assigneeId: assigneeId ? Number(assigneeId) : null,
                }),
            });
            await onCreated();
            onClose();
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSubmitting(false);
        }
    }

    return (
      <Modal open={true} onClose={onClose} title="Add Task">
        <form onSubmit={submit} className="space-y-4">
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          {collaborations.length === 0 ? (
            <p className="text-sm text-slate-500">Join or create a collaboration before adding tasks.</p>
          ) : (<>
            <Select label="Collaboration *" value={collaborationId} onChange={event => selectCollaboration(event.target.value)} required>
              {collaborations.map(collaboration => (
                <option key={collaboration.id} value={collaboration.id}>
                  {collaboration.problem?.title || collaboration.title}
                </option>
              ))}
            </Select>
            <Input label="Task title *" value={title} onChange={event => setTitle(event.target.value)} maxLength={255} required autoFocus/>
            <Textarea label="Description" value={description} onChange={event => setDescription(event.target.value)} rows={3}/>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select label="Assignee" value={assigneeId} onChange={event => setAssigneeId(event.target.value)}>
                <option value="">Unassigned</option>
                {assignees.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}
              </Select>
              <Select label="Priority" value={priority} onChange={event => setPriority(event.target.value)}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </Select>
              <Select label="Status" value={status} onChange={event => setStatus(event.target.value)}>
                <option value="todo">To Do</option>
                <option value="in-progress">In Progress</option>
                <option value="review">Review</option>
                <option value="completed">Completed</option>
              </Select>
              <Input label="Due date *" type="date" value={dueDate} onChange={event => setDueDate(event.target.value)} required/>
            </div>
          </>)}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={submitting} disabled={collaborations.length === 0}>Create Task</Button>
          </div>
        </form>
      </Modal>
    );
}
