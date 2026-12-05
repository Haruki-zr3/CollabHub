import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { Avatar, Button, PriorityBadge, ProgressBar, Tabs } from '../components/ui';
import { CheckCircle, Calendar, Plus, ArrowRight } from 'lucide-react';
import { apiRequest, withUserId } from '../api';
import TaskFormModal from '../components/TaskFormModal';

const statusConfig = {
    todo: { label: 'To Do', color: 'bg-slate-100 text-slate-700 border-slate-200' },
    'in-progress': { label: 'In Progress', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
    review: { label: 'Review', color: 'bg-amber-50 text-amber-700 border-amber-200' },
    completed: { label: 'Completed', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};
const statusOrder = ['todo', 'in-progress', 'review', 'completed'];
const priorityOrder = { critical: 0, high: 1, medium: 2, low: 3 };

function fetchTaskData(user) {
    return Promise.all([
        apiRequest(withUserId('/tasks', user.id)),
        apiRequest(withUserId('/collaborations', user.id)),
    ]);
}

function TaskRow({ task, navigate, onToggle, updating }) {
    const config = statusConfig[task.status] || statusConfig.todo;
    const [today] = useState(() => {
        const date = new Date();
        date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
        return date.toISOString().slice(0, 10);
    });
    const overdue = task.dueDate && task.dueDate < today && task.status !== 'completed';
    return (<div className="flex items-center gap-4 px-4 py-3.5 border-b border-slate-100 last:border-0 hover:bg-slate-50 transition-colors group">
      <button
        type="button"
        aria-label={`${task.status === 'completed' ? 'Reopen' : 'Complete'} task ${task.title}`}
        disabled={updating}
        onClick={() => onToggle(task)}
        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors disabled:opacity-50 ${task.status === 'completed' ? 'bg-emerald-500 border-emerald-500' : 'border-slate-300 hover:border-indigo-500'}`}>
        {task.status === 'completed' && <CheckCircle className="w-3.5 h-3.5 text-white"/>}
      </button>

      <div className="flex-1 min-w-0">
        <p className={`text-sm font-medium ${task.status === 'completed' ? 'text-slate-400 line-through' : 'text-slate-800'}`}>
          {task.title}
        </p>
        {task.description && <p className="text-xs text-slate-400 mt-0.5 truncate">{task.description}</p>}
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <PriorityBadge priority={task.priority}/>
        <span className={`text-xs px-2.5 py-1 rounded-full border font-medium ${config.color}`}>
          {config.label}
        </span>
        <span className={`text-xs flex items-center gap-1 ${overdue ? 'text-red-500' : 'text-slate-400'}`}>
          <Calendar className="w-3.5 h-3.5"/>
          {overdue ? 'Overdue · ' : ''}
          {task.dueDate ? new Date(`${task.dueDate}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'No due date'}
        </span>
        {task.assignee ? (
          <span title={`Assigned to ${task.assignee.name}`}><Avatar student={task.assignee} size="xs"/></span>
        ) : <span className="text-xs text-slate-400 w-6 text-center">—</span>}
        <button onClick={() => navigate('workspace', { collaborationId: task.collaborationId })} className="text-xs text-indigo-600 opacity-0 group-hover:opacity-100 transition-opacity font-medium flex items-center gap-1">
          View <ArrowRight className="w-3 h-3"/>
        </button>
      </div>
    </div>);
}

export default function Tasks({ navigate }) {
    const { user } = useAuth();
    const [tab, setTab] = useState('all');
    const [sort, setSort] = useState('dueDate');
    const [allTasks, setAllTasks] = useState([]);
    const [collaborationList, setCollaborationList] = useState([]);
    const [loading, setLoading] = useState(Boolean(user));
    const [loadError, setLoadError] = useState('');
    const [updatingTaskId, setUpdatingTaskId] = useState(null);
    const [showAddTask, setShowAddTask] = useState(false);

    const loadData = useCallback(async () => {
        if (!user) {
            return;
        }
        try {
            const [taskData, collabData] = await fetchTaskData(user);
            setAllTasks(taskData);
            setCollaborationList(collabData);
            setLoadError('');
        } catch (error) {
            setLoadError(error.message);
        }
    }, [user]);

    useEffect(() => {
        if (!user) return;
        let current = true;
        async function loadInitialData() {
            try {
                const [taskData, collabData] = await fetchTaskData(user);
                if (!current) return;
                setAllTasks(taskData);
                setCollaborationList(collabData);
                setLoadError('');
            } catch (error) {
                if (current) setLoadError(error.message);
            } finally {
                if (current) setLoading(false);
            }
        }
        loadInitialData();
        return () => { current = false; };
    }, [user]);

    const grouped = {
        all: allTasks,
        todo: allTasks.filter(task => task.status === 'todo'),
        'in-progress': allTasks.filter(task => task.status === 'in-progress'),
        review: allTasks.filter(task => task.status === 'review'),
        completed: allTasks.filter(task => task.status === 'completed'),
    };
    const displayTasks = grouped[tab] || allTasks;
    const completedCount = grouped.completed.length;
    const totalCount = allTasks.length;
    const tabs = [
        { id: 'all', label: 'All Tasks', count: totalCount },
        { id: 'todo', label: 'To Do', count: grouped.todo.length },
        { id: 'in-progress', label: 'In Progress', count: grouped['in-progress'].length },
        { id: 'review', label: 'Review', count: grouped.review.length },
        { id: 'completed', label: 'Completed', count: completedCount },
    ];
    const byCollab = collaborationList.map(collaboration => ({
        collab: collaboration,
        tasks: displayTasks
            .filter(task => String(task.collaborationId) === String(collaboration.id))
            .slice()
            .sort((a, b) => {
                if (sort === 'priority') return (priorityOrder[a.priority] ?? 2) - (priorityOrder[b.priority] ?? 2);
                if (sort === 'status') return statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status);
                return new Date(`${a.dueDate}T00:00:00`) - new Date(`${b.dueDate}T00:00:00`);
            }),
    })).filter(group => group.tasks.length > 0);

    async function toggleTask(task) {
        const newStatus = task.status === 'completed' ? 'todo' : 'completed';
        setUpdatingTaskId(task.id);
        setLoadError('');
        try {
            await apiRequest(withUserId(`/tasks/${task.id}`, user.id), {
                method: 'PATCH',
                body: JSON.stringify({ status: newStatus }),
            });
            setAllTasks(tasks => tasks.map(item => item.id === task.id ? { ...item, status: newStatus } : item));
        } catch (error) {
            setLoadError(error.message);
        } finally {
            setUpdatingTaskId(null);
        }
    }

    return (<div className="p-6 max-w-[1200px] mx-auto space-y-5">
      {loadError && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{loadError}</p>}

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
            { label: 'Total Tasks', value: totalCount, color: 'text-slate-900', bg: 'bg-slate-50' },
            { label: 'In Progress', value: grouped['in-progress'].length, color: 'text-indigo-600', bg: 'bg-indigo-50' },
            { label: 'Pending Review', value: grouped.review.length, color: 'text-amber-600', bg: 'bg-amber-50' },
            { label: 'Completed', value: completedCount, color: 'text-emerald-600', bg: 'bg-emerald-50' },
        ].map(stat => (<div key={stat.label} className={`rounded-xl border border-slate-200 p-4 ${stat.bg}`}>
            <p className={`text-2xl font-bold ${stat.color} font-display`}>{stat.value}</p>
            <p className="text-sm text-slate-500 mt-0.5">{stat.label}</p>
          </div>))}
      </div>

      {/* Overall progress */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-semibold text-slate-900 font-display">Overall Completion</h3>
          <span className="text-sm font-bold text-slate-900">{completedCount}/{totalCount} tasks</span>
        </div>
        <ProgressBar value={completedCount} max={totalCount || 1} size="md" showLabel/>
      </div>

      {/* Filters */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <Tabs tabs={tabs} activeTab={tab} onChange={setTab}/>
        <div className="flex items-center gap-2">
          <select aria-label="Sort tasks" value={sort} onChange={event => setSort(event.target.value)} className="h-8 px-3 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer">
            <option value="dueDate">Due Date</option>
            <option value="priority">Priority</option>
            <option value="status">Status</option>
          </select>
          <Button size="sm" variant="outline" icon={<Plus className="w-4 h-4"/>} onClick={() => setShowAddTask(true)} disabled={!collaborationList.length}>
            Add Task
          </Button>
        </div>
      </div>

      {loading ? (<div className="text-center py-20 text-sm text-slate-500">Loading tasks…</div>) :
        byCollab.length === 0 ? (<div className="text-center py-20">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 mx-auto mb-4">
            <CheckCircle className="w-7 h-7"/>
          </div>
          <p className="font-semibold text-slate-700 font-display">{tab === 'all' ? 'No tasks yet' : `No ${tabs.find(item => item.id === tab)?.label.toLowerCase()} tasks`}</p>
          <p className="text-sm text-slate-500 mt-1">
            {collaborationList.length ? 'Add a task to one of your collaborations to get started.' : 'Join or create a collaboration before adding tasks.'}
          </p>
        </div>) : (byCollab.map(({ collab, tasks }) => (<div key={collab.id} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50">
              <div className="flex items-center gap-3">
                <div className="w-2 h-2 rounded-full bg-indigo-500"/>
                <h4 className="font-semibold text-slate-800 text-sm">{collab.problem.title}</h4>
                <span className="text-xs text-slate-400">{tasks.length} tasks</span>
              </div>
              <button onClick={() => navigate('workspace', { collaborationId: collab.id })} className="text-xs text-indigo-600 hover:text-indigo-700 font-medium flex items-center gap-1">
                Open workspace <ArrowRight className="w-3 h-3"/>
              </button>
            </div>
            <div>
              {tasks.map(task => (<TaskRow key={task.id} task={task} navigate={navigate} onToggle={toggleTask} updating={updatingTaskId === task.id}/>))}
            </div>
          </div>)))}

      <TaskFormModal
        open={showAddTask}
        onClose={() => setShowAddTask(false)}
        collaborations={collaborationList}
        userId={user?.id}
        onCreated={loadData}
      />
    </div>);
}
