import React, { useEffect, useMemo, useState } from 'react';
import { useAuth, authUserToStudent } from '../context/AuthContext';
import { Avatar, AvatarGroup, Badge, Button, Card, ProgressBar, PriorityBadge, UnderlineTabs } from '../components/ui';
import { ArrowLeft, Plus, Calendar, CheckCircle, MessageSquare, FileText, Activity, MoreHorizontal } from 'lucide-react';
import { apiRequest, withUserId } from '../api';
import TaskFormModal from '../components/TaskFormModal';
const columns = [
    { id: 'todo', label: 'To Do', color: 'text-slate-600', bg: 'bg-slate-100' },
    { id: 'in-progress', label: 'In Progress', color: 'text-indigo-700', bg: 'bg-indigo-100' },
    { id: 'review', label: 'Review', color: 'text-amber-700', bg: 'bg-amber-100' },
    { id: 'completed', label: 'Completed', color: 'text-emerald-700', bg: 'bg-emerald-100' },
];
function KanbanCard({ task, onMove, saving }) {
    const [menuOpen, setMenuOpen] = useState(false);
    const statuses = ['todo', 'in-progress', 'review', 'completed'];
    const currentIdx = statuses.indexOf(task.status);
    return (<div className="kanban-card bg-white rounded-xl border border-slate-200 p-3.5 mb-2.5 last:mb-0">
      <div className="flex items-start justify-between gap-2 mb-2">
        <h4 className="text-sm font-semibold text-slate-900 leading-snug flex-1">{task.title}</h4>
        <div className="relative">
          <button disabled={saving} onClick={() => setMenuOpen(o => !o)} className="w-6 h-6 flex items-center justify-center text-slate-400 hover:text-slate-700 transition-colors rounded disabled:opacity-50">
            <MoreHorizontal className="w-4 h-4"/>
          </button>
          {menuOpen && (<div className="absolute right-0 top-full mt-1 z-10 bg-white rounded-lg border border-slate-200 shadow-md min-w-[140px] py-1 text-sm">
              {currentIdx > 0 && (<button onClick={() => { onMove(task.id, statuses[currentIdx - 1]); setMenuOpen(false); }} className="w-full text-left px-3 py-1.5 hover:bg-slate-50 text-slate-700">
                  ← Move back
                </button>)}
              {currentIdx < statuses.length - 1 && (<button onClick={() => { onMove(task.id, statuses[currentIdx + 1]); setMenuOpen(false); }} className="w-full text-left px-3 py-1.5 hover:bg-slate-50 text-slate-700">
                  → Move forward
                </button>)}
            </div>)}
        </div>
      </div>

      <p className="text-xs text-slate-500 mb-3 line-clamp-2">{task.description}</p>

      <div className="flex items-center gap-1.5 mb-3">
        <PriorityBadge priority={task.priority}/>
      </div>

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          {task.assignee && <Avatar student={task.assignee} size="xs"/>}
          <span className="text-xs text-slate-500">{task.assignee?.name.split(' ')[0] || 'Unassigned'}</span>
        </div>
        <span className="text-xs text-slate-400 flex items-center gap-1">
          <Calendar className="w-3 h-3"/>
          {new Date(task.dueDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
        </span>
      </div>
    </div>);
}
export default function CollaborationWorkspace({ navigate, context }) {
    const { user } = useAuth();
    const authStudent = user ? authUserToStudent(user) : null;
    const [collab, setCollab] = useState(null);
    const [tab, setTab] = useState('tasks');
    const [tasks, setTasks] = useState([]);
    const [resources, setResources] = useState([]);
    const [activity, setActivity] = useState([]);
    const [message, setMessage] = useState('');
    const [messages, setMessages] = useState([]);
    const [taskError, setTaskError] = useState('');
    const [savingTaskId, setSavingTaskId] = useState(null);
    const [showAddTask, setShowAddTask] = useState(false);
    const [newTaskStatus, setNewTaskStatus] = useState('todo');
    const [resourceTitle, setResourceTitle] = useState('');
    const [resourceUrl, setResourceUrl] = useState('');
    const [savingResource, setSavingResource] = useState(false);
    const [deletingResourceId, setDeletingResourceId] = useState(null);
    const taskCollaborations = useMemo(() => collab ? [collab] : [], [collab]);
    useEffect(() => {
        if (!user || !context.collaborationId) return;
        Promise.all([
            apiRequest(withUserId('/collaborations', user.id)),
            apiRequest(withUserId('/tasks', user.id)),
            apiRequest(withUserId(`/collaborations/${context.collaborationId}/resources`, user.id)),
            apiRequest(withUserId(`/collaborations/${context.collaborationId}/activity`, user.id)),
        ]).then(([collaborations, allTasks, resourcesData, activityData]) => {
            const selected = collaborations.find(item => String(item.id) === String(context.collaborationId));
            if (!selected) {
                setTaskError('This collaboration could not be found or you no longer have access to it.');
                return;
            }
            const lead = {
                ...selected.lead,
                initials: selected.lead.name.split(' ').map(name => name[0]).join('').slice(0, 2).toUpperCase(),
                avatarColor: '#4F46E5',
            };
            const collaborationTasks = allTasks
                .filter(task => String(task.collaborationId) === String(selected.id))
                .map(task => task.assignee ? {
                    ...task,
                    assignee: {
                        ...task.assignee,
                        initials: task.assignee.initials || task.assignee.name.split(' ').map(name => name[0]).join('').slice(0, 2).toUpperCase(),
                        avatarColor: task.assignee.avatarColor || '#0284C7',
                    },
                } : task);
            setCollab({
                ...selected,
                title: selected.problem.title,
                description: selected.problem.description,
                deadline: selected.problem.deadline,
                startDate: selected.createdAt,
                lead,
                members: selected.members?.length ? selected.members : [lead],
            });
            setTasks(collaborationTasks);
            setResources(resourcesData);
            setActivity(activityData);
        }).catch(() => {
            setCollab(null);
            setTasks([]);
            setTaskError('Unable to load collaboration tasks. Please try again.');
        });
    }, [context.collaborationId, user]);
    async function moveTask(taskId, newStatus) {
        setSavingTaskId(taskId);
        setTaskError('');
        try {
            await apiRequest(withUserId(`/tasks/${taskId}`, user.id), {
                method: 'PATCH',
                body: JSON.stringify({ status: newStatus }),
            });
            const updatedTasks = tasks.map(task => task.id === taskId ? { ...task, status: newStatus } : task);
            setTasks(updatedTasks);
            await reloadActivity();
            const completed = updatedTasks.filter(task => task.status === 'completed').length;
            setCollab(current => ({ ...current, progress: updatedTasks.length ? Math.round((completed / updatedTasks.length) * 100) : 0 }));
        } catch (error) {
            setTaskError(error.message);
        } finally {
            setSavingTaskId(null);
        }
    }
    async function reloadTasks() {
        try {
            const allTasks = await apiRequest(withUserId('/tasks', user.id));
            const collaborationTasks = allTasks.filter(task => String(task.collaborationId) === String(collab.id));
            setTasks(collaborationTasks.map(task => task.assignee ? {
                ...task,
                assignee: {
                    ...task.assignee,
                    initials: task.assignee.initials || task.assignee.name.split(' ').map(name => name[0]).join('').slice(0, 2).toUpperCase(),
                    avatarColor: task.assignee.avatarColor || '#0284C7',
                },
            } : task));
            const completed = collaborationTasks.filter(task => task.status === 'completed').length;
            setCollab(current => ({ ...current, progress: collaborationTasks.length ? Math.round((completed / collaborationTasks.length) * 100) : 0 }));
            await reloadActivity();
        } catch (error) {
            setTaskError(error.message);
        }
    }
    async function reloadActivity() {
        try {
            const activityData = await apiRequest(withUserId(`/collaborations/${collab.id}/activity`, user.id));
            setActivity(activityData);
        } catch (error) {
            setTaskError(error.message);
        }
    }
    async function addResource(event) {
        event.preventDefault();
        setSavingResource(true);
        setTaskError('');
        try {
            const resource = await apiRequest(withUserId(`/collaborations/${collab.id}/resources`, user.id), {
                method: 'POST',
                body: JSON.stringify({ title: resourceTitle, url: resourceUrl }),
            });
            setResources(current => [resource, ...current]);
            setResourceTitle('');
            setResourceUrl('');
            await reloadActivity();
        } catch (error) {
            setTaskError(error.message);
        } finally {
            setSavingResource(false);
        }
    }
    async function deleteResource(resource) {
        if (!window.confirm(`Remove "${resource.title}" from this workspace?`)) return;
        setDeletingResourceId(resource.id);
        setTaskError('');
        try {
            await apiRequest(withUserId(`/collaborations/${collab.id}/resources/${resource.id}`, user.id), { method: 'DELETE' });
            setResources(current => current.filter(item => item.id !== resource.id));
            await reloadActivity();
        } catch (error) {
            setTaskError(error.message);
        } finally {
            setDeletingResourceId(null);
        }
    }
    function sendMessage() {
        if (!message.trim())
            return;
        setMessages(ms => [...ms, { id: String(ms.length + 1), text: message, from: null, fromSelf: true, time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) }]);
        setMessage('');
    }
    if (!collab) {
        return <div className="p-6 text-center text-sm text-slate-500">
          {taskError || 'Loading collaboration workspace…'}
          {taskError && <button onClick={() => navigate('my-collaborations')} className="ml-2 text-indigo-600 hover:underline">Back to collaborations</button>}
        </div>;
    }
    const workspaceTabs = [
        { id: 'overview', label: 'Overview', icon: <Activity className="w-4 h-4"/> },
        { id: 'tasks', label: 'Tasks', icon: <CheckCircle className="w-4 h-4"/>, count: tasks.length },
        { id: 'discussion', label: 'Discussion', icon: <MessageSquare className="w-4 h-4"/>, count: messages.length },
        { id: 'files', label: 'Files', icon: <FileText className="w-4 h-4"/> },
        { id: 'activity', label: 'Activity', icon: <Activity className="w-4 h-4"/> },
    ];
    const completedByMember = collab.members.map(m => ({
        member: m,
        completed: tasks.filter(t => String(t.assignee?.id) === String(m.id) && t.status === 'completed').length,
        total: tasks.filter(t => String(t.assignee?.id) === String(m.id)).length,
    }));
    return (<div className="flex flex-col h-[calc(100vh-64px)]">
      {/* Workspace header */}
      <div className="bg-white border-b border-slate-200 px-6 py-4 shrink-0">
        <button onClick={() => navigate('my-collaborations')} className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900 mb-3 group">
          <ArrowLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform"/>
          Back to Collaborations
        </button>
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <h1 className="text-xl font-bold text-slate-900 font-display">{collab.title}</h1>
              <Badge variant={collab.status === 'active' ? 'green' : 'amber'} dot>
                {collab.status === 'active' ? 'Active' : 'Paused'}
              </Badge>
            </div>
            <p className="text-sm text-slate-500">{collab.description}</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex flex-col items-end">
              <div className="flex items-center gap-2 mb-1.5">
                <span className="text-sm text-slate-500">Progress</span>
                <span className="text-sm font-bold text-slate-900">{collab.progress}%</span>
              </div>
              <ProgressBar value={collab.progress} className="w-48" size="md"/>
            </div>
            <div className="flex flex-col items-end gap-1">
              <AvatarGroup students={collab.members} max={5}/>
              <span className="text-xs text-slate-400 flex items-center gap-1">
                <Calendar className="w-3 h-3"/>
                Due {new Date(collab.deadline).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
              </span>
            </div>
            <Button size="sm" variant="outline" icon={<Plus className="w-4 h-4"/>} onClick={() => { setNewTaskStatus('todo'); setShowAddTask(true); }}>
              Add Task
            </Button>
          </div>
        </div>

        <UnderlineTabs tabs={workspaceTabs} activeTab={tab} onChange={setTab} className="mt-4"/>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto bg-slate-50">
        {taskError && <p role="alert" className="m-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{taskError}</p>}
        {tab === 'overview' && (<div className="p-6 max-w-5xl mx-auto space-y-5 fade-in">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <Card className="lg:col-span-2">
                <h3 className="font-semibold text-slate-900 font-display mb-3">Project Overview</h3>
                <p className="text-sm text-slate-700 leading-relaxed">{collab.description}</p>
                <div className="grid grid-cols-2 gap-4 mt-4 pt-4 border-t border-slate-100">
                  {[
                { label: 'Start Date', value: new Date(collab.startDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) },
                { label: 'Deadline', value: new Date(collab.deadline).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) },
                { label: 'Team Size', value: `${collab.members.length} members` },
                { label: 'Open Tasks', value: tasks.filter(t => t.status !== 'completed').length },
            ].map(s => (<div key={s.label}>
                      <p className="text-xs text-slate-500 mb-0.5">{s.label}</p>
                      <p className="font-semibold text-slate-900 text-sm">{s.value}</p>
                    </div>))}
                </div>
              </Card>

              <Card>
                <h3 className="font-semibold text-slate-900 font-display mb-4">Team Members</h3>
                <div className="space-y-3">
                  {collab.members.map(m => (<div key={m.id} className="flex items-center gap-2.5">
                      <Avatar student={m} size="sm"/>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-slate-800 truncate">{m.name}</p>
                        <p className="text-xs text-slate-500">{m.id === collab.lead.id ? 'Lead' : 'Member'}</p>
                      </div>
                      {m.id === collab.lead.id && <Badge variant="indigo">Lead</Badge>}
                    </div>))}
                </div>
              </Card>
            </div>

            {/* Contribution tracking */}
            <Card>
              <h3 className="font-semibold text-slate-900 font-display mb-4">Contribution Tracking</h3>
              <div className="space-y-4">
                {completedByMember.map(({ member, completed, total }) => {
                const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
                return (<div key={member.id} className="flex items-center gap-4">
                      <Avatar student={member} size="sm"/>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-sm font-medium text-slate-800">{member.name}</span>
                          <span className="text-xs text-slate-500">{completed}/{total} tasks · {pct}%</span>
                        </div>
                        <ProgressBar value={pct} size="sm" color={pct > 60 ? 'bg-emerald-500' : pct > 30 ? 'bg-indigo-500' : 'bg-amber-500'}/>
                      </div>
                    </div>);
            })}
              </div>
            </Card>

          </div>)}

        {tab === 'tasks' && (<div className="p-6 fade-in">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {columns.map(col => {
                const colTasks = tasks.filter(t => t.status === col.id);
                return (<div key={col.id}>
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <span className={`text-sm font-semibold ${col.color}`}>{col.label}</span>
                        <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${col.bg} ${col.color}`}>
                          {colTasks.length}
                        </span>
                      </div>
                      <button onClick={() => { setNewTaskStatus(col.id); setShowAddTask(true); }} className="w-6 h-6 flex items-center justify-center text-slate-400 hover:text-slate-700 transition-colors hover:bg-slate-100 rounded">
                        <Plus className="w-4 h-4"/>
                      </button>
                    </div>
                    <div className="min-h-[200px]">
                      {colTasks.map(task => (<KanbanCard key={task.id} task={task} onMove={moveTask} saving={savingTaskId !== null}/>))}
                      {colTasks.length === 0 && (<div className="border-2 border-dashed border-slate-200 rounded-xl p-6 text-center">
                          <p className="text-xs text-slate-400">No tasks here</p>
                        </div>)}
                    </div>
                  </div>);
            })}
            </div>
          </div>)}

        {tab === 'discussion' && (<div className="p-6 max-w-3xl mx-auto fade-in">
            <div style={{ height: 'calc(100vh - 260px)' }}>
              <Card padding={false} className="flex flex-col h-full">
              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {messages.map(msg => {
                const isMe = msg.fromSelf === true;
                const msgStudent = isMe ? authStudent : msg.from;
                return (<div key={msg.id} className={`flex items-start gap-3 ${isMe ? 'flex-row-reverse' : ''}`}>
                      {msgStudent && <Avatar student={msgStudent} size="sm"/>}
                      <div className={`max-w-md ${isMe ? 'items-end' : 'items-start'} flex flex-col`}>
                        <div className="flex items-center gap-2 mb-1">
                          {!isMe && msgStudent && <span className="text-xs font-semibold text-slate-700">{msgStudent.name.split(' ')[0]}</span>}
                          <span className="text-xs text-slate-400">{msg.time}</span>
                        </div>
                        <div className={`px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${isMe ? 'bg-indigo-600 text-white rounded-tr-sm' : 'bg-white border border-slate-200 text-slate-800 rounded-tl-sm'}`}>
                          {msg.text}
                        </div>
                      </div>
                    </div>);
            })}
              </div>

              {/* Input */}
              <div className="border-t border-slate-200 p-4">
                <div className="flex gap-3">
                  {authStudent && <Avatar student={authStudent} size="sm"/>}
                  <div className="flex-1 flex gap-2">
                    <input type="text" value={message} onChange={e => setMessage(e.target.value)} onKeyDown={e => { if (e.key === 'Enter')
            sendMessage(); }} placeholder="Type a message…" className="flex-1 h-9 rounded-lg border border-slate-300 text-sm px-3 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent"/>
                    <Button size="sm" onClick={sendMessage}>Send</Button>
                  </div>
                </div>
              </div>
              </Card>
            </div>
          </div>)}

        {tab === 'files' && (<div className="p-6 max-w-3xl mx-auto fade-in">
            <Card>
              <div className="mb-4">
                <h3 className="font-semibold text-slate-900 font-display">Project Files</h3>
                <p className="mt-1 text-xs text-slate-500">Share links to files stored in your team's preferred cloud storage.</p>
              </div>
              <form onSubmit={addResource} className="mb-5 grid gap-3 sm:grid-cols-[1fr_2fr_auto]">
                <input required maxLength={255} value={resourceTitle} onChange={event => setResourceTitle(event.target.value)} placeholder="Resource name" aria-label="Resource name" className="h-10 rounded-lg border border-slate-300 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
                <input required type="url" value={resourceUrl} onChange={event => setResourceUrl(event.target.value)} placeholder="https://…" aria-label="Resource URL" className="h-10 rounded-lg border border-slate-300 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
                <Button type="submit" size="sm" loading={savingResource} icon={<Plus className="w-4 h-4"/>}>Add link</Button>
              </form>
              {resources.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">No shared file links yet.</p> : <div className="divide-y divide-slate-100">
                {resources.map(resource => <div key={resource.id} className="flex items-center gap-3 py-3">
                  <FileText className="h-5 w-5 shrink-0 text-indigo-600"/>
                  <div className="min-w-0 flex-1">
                    <a href={resource.url} target="_blank" rel="noreferrer" className="block truncate text-sm font-medium text-indigo-700 hover:underline">{resource.title}</a>
                    <p className="text-xs text-slate-500">Shared by {resource.owner.name} · {new Date(resource.createdAt).toLocaleDateString()}</p>
                  </div>
                  {(String(resource.owner.id) === String(user.id) || String(collab.lead.id) === String(user.id)) && <Button size="xs" variant="ghost" loading={deletingResourceId === resource.id} onClick={() => deleteResource(resource)}>Remove</Button>}
                </div>)}
              </div>}
            </Card>
          </div>)}

        {tab === 'activity' && (<div className="p-6 max-w-3xl mx-auto fade-in">
            <Card>
              <h3 className="font-semibold text-slate-900 font-display mb-4">Recent Activity</h3>
              {activity.length === 0 ? <p className="text-sm text-slate-500">No activity recorded yet.</p> : <div className="space-y-4">
                {activity.map(item => <div key={item.id} className="flex items-start gap-3">
                  <Avatar student={item.user} size="sm"/>
                  <div className="flex-1">
                    <p className="text-sm text-slate-700"><span className="font-semibold">{item.user.name}</span> <span className="text-slate-500">{item.summary}</span></p>
                    <p className="mt-0.5 text-xs text-slate-400">{new Date(item.createdAt).toLocaleString()}</p>
                  </div>
                </div>)}
              </div>}
            </Card>
          </div>)}
      </div>
      <TaskFormModal
        open={showAddTask}
        onClose={() => setShowAddTask(false)}
        collaborations={taskCollaborations}
        userId={user?.id}
        initialCollaborationId={collab.id}
        initialStatus={newTaskStatus}
        onCreated={reloadTasks}
      />
    </div>);
}
