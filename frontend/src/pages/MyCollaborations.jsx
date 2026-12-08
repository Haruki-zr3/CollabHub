import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { AvatarGroup, Badge, Button, Card, ProgressBar, Tabs } from '../components/ui';
import { Calendar, CheckSquare, Users, ArrowRight, Plus, Zap, Clock } from 'lucide-react';
import { apiRequest, withUserId } from '../api';
export default function MyCollaborations({ navigate }) {
    const { user } = useAuth();
    const [tab, setTab] = useState('active');
    const [collaborationList, setCollaborationList] = useState([]);
    const [taskList, setTaskList] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [statusError, setStatusError] = useState('');
    const [updatingId, setUpdatingId] = useState(null);
    const tabs = [
        { id: 'active', label: 'Active', count: collaborationList.filter(c => c.status === 'active').length },
        { id: 'completed', label: 'Completed', count: collaborationList.filter(c => c.status === 'completed').length },
        { id: 'paused', label: 'Paused', count: collaborationList.filter(c => c.status === 'paused').length },
    ];
    useEffect(() => {
        if (!user) {
            setLoading(false);
            return;
        }
        let current = true;
        Promise.all([
            apiRequest(withUserId('/collaborations', user.id)),
            apiRequest(withUserId('/tasks', user.id)),
        ]).then(([collaborationData, tasks]) => {
            if (!current) return;
            setCollaborationList(collaborationData.map(item => ({
                ...item, title: item.problem.title, description: item.problem.description,
                deadline: item.problem.deadline, lead: item.lead, members: item.members || [],
                tasks: tasks.filter(task => String(task.collaborationId) === String(item.id)),
            })));
            setTaskList(tasks);
        }).catch(error => {
            if (current) setLoadError(error.message);
        }).finally(() => {
            if (current) setLoading(false);
        });
        return () => { current = false; };
    }, [user]);
    async function changeStatus(collaboration, status) {
        setUpdatingId(collaboration.id);
        setStatusError('');
        try {
            await apiRequest(withUserId(`/collaborations/${collaboration.id}`, user.id), {
                method: 'PATCH',
                body: JSON.stringify({ status }),
            });
            setCollaborationList(items => items.map(item => item.id === collaboration.id ? { ...item, status } : item));
        } catch (error) {
            setStatusError(error.message);
        } finally {
            setUpdatingId(null);
        }
    }
    const completedCollaborations = collaborationList.filter(collab => collab.status === 'completed');
    const activeCollaborations = collaborationList.filter(collab => collab.status === 'active');
    const pausedCollaborations = collaborationList.filter(collab => collab.status === 'paused');
    const completedTasks = taskList.filter(task => task.status === 'completed').length;
    return (<div className="p-6 max-w-[1200px] mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-slate-500">{activeCollaborations.length} active, {completedCollaborations.length} completed</p>
        </div>
        {(loadError || statusError) && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{loadError || statusError}</p>}
        <Button size="sm" icon={<Plus className="w-4 h-4"/>} onClick={() => navigate('discover')}>
          Find a Problem
        </Button>
      </div>

      {/* Overview stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
            { label: 'Active Collaborations', value: activeCollaborations.length, icon: <Users className="w-4 h-4"/>, color: 'bg-indigo-500' },
            { label: 'Tasks Completed', value: completedTasks, icon: <CheckSquare className="w-4 h-4"/>, color: 'bg-emerald-500' },
            { label: 'Total Contributions', value: user?.contributions ?? 0, icon: <Zap className="w-4 h-4"/>, color: 'bg-amber-500' },
            { label: 'Hours Contributed', value: 'Not tracked', icon: <Clock className="w-4 h-4"/>, color: 'bg-violet-500' },
        ].map(s => (<Card key={s.label} className="flex flex-col gap-3">
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${s.color}`}>
              <span className="text-white w-4 h-4">{s.icon}</span>
            </div>
            <div>
              <p className="text-2xl font-bold text-slate-900 font-display">{s.value}</p>
              <p className="text-xs text-slate-500">{s.label}</p>
            </div>
          </Card>))}
      </div>

      {/* Tabs */}
      <Tabs tabs={tabs} activeTab={tab} onChange={setTab} className="w-fit"/>

      {/* Active collaborations */}
      {loading ? <p className="py-16 text-center text-sm text-slate-500">Loading collaborations…</p> : tab === 'active' && (<div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {activeCollaborations.length === 0 ? <p className="col-span-full py-16 text-center text-sm text-slate-500">No active collaborations yet.</p> : activeCollaborations.map(collab => {
                const todoCount = collab.tasks.filter(t => t.status === 'todo').length;
                const inProgressCount = collab.tasks.filter(t => t.status === 'in-progress').length;
                const completedCount = collab.tasks.filter(t => t.status === 'completed').length;
                return (<Card key={collab.id} onClick={() => navigate('problem-details', { problemId: collab.problem.id })} className="cursor-pointer hover:shadow-md hover:border-slate-300 transition-all">
                {/* Header */}
                <div className="flex items-start justify-between mb-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <Badge variant={collab.status === 'active' ? 'green' : 'amber'} dot>
                        {collab.status === 'active' ? 'Active' : 'Paused'}
                      </Badge>
                      {String(collab.lead.id) === String(user?.id) && (<Badge variant="indigo">Lead</Badge>)}
                    </div>
                    <h3 className="font-bold text-slate-900 font-display text-lg leading-snug">{collab.title}</h3>
                    <p className="text-sm text-slate-500 mt-1 line-clamp-2">{collab.description}</p>
                  </div>
                </div>

                {/* Progress */}
                <div className="mb-4">
                  <div className="flex items-center justify-between text-sm mb-2">
                    <span className="text-slate-600 font-medium">Overall Progress</span>
                    <span className="font-bold text-slate-900">{collab.progress}%</span>
                  </div>
                  <ProgressBar value={collab.progress} size="md"/>
                </div>

                {/* Task breakdown */}
                <div className="grid grid-cols-4 gap-2 mb-4">
                  {[
                        { label: 'Todo', count: todoCount, color: 'bg-slate-100 text-slate-700' },
                        { label: 'In Progress', count: inProgressCount, color: 'bg-indigo-50 text-indigo-700' },
                        { label: 'Review', count: collab.tasks.filter(t => t.status === 'review').length, color: 'bg-amber-50 text-amber-700' },
                        { label: 'Done', count: completedCount, color: 'bg-emerald-50 text-emerald-700' },
                    ].map(s => (<div key={s.label} className={`rounded-lg p-2 text-center ${s.color}`}>
                      <p className="font-bold text-lg leading-tight font-display">{s.count}</p>
                      <p className="text-[10px] font-medium">{s.label}</p>
                    </div>))}
                </div>

                {/* Meta */}
                <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                  <div className="flex items-center gap-3">
                    <AvatarGroup students={collab.members} max={4} size="sm"/>
                    <span className="text-xs text-slate-500">{collab.members.length} members</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-500 flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5"/>
                      {new Date(collab.deadline).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                    </span>
                    <Button size="xs" onClick={event => { event.stopPropagation(); navigate('workspace', { collaborationId: collab.id }); }} iconRight={<ArrowRight className="w-3 h-3"/>}>
                      Open
                    </Button>
                    {String(collab.lead.id) === String(user?.id) && <Button size="xs" variant="outline" disabled={updatingId === collab.id} onClick={event => { event.stopPropagation(); changeStatus(collab, 'paused'); }}>Pause</Button>}
                    {String(collab.lead.id) === String(user?.id) && collab.tasks.length > 0 && collab.tasks.every(task => task.status === 'completed') && <Button size="xs" variant="secondary" disabled={updatingId === collab.id} onClick={event => { event.stopPropagation(); changeStatus(collab, 'completed'); }}>Complete</Button>}
                  </div>
                </div>
              </Card>);
            })}
        </div>)}

      {!loading && tab === 'completed' && (<div className="space-y-4">
          {completedCollaborations.length === 0 ? (<div className="text-center py-20 text-slate-500">
              <p className="font-medium text-slate-700">No completed collaborations</p>
              <p className="text-sm mt-1">Completed collaborations will appear here.</p>
            </div>) : completedCollaborations.map(collab => (<Card key={collab.id} className="hover:shadow-sm transition-shadow">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <Badge variant="slate" dot>Completed</Badge>
                  <h3 className="font-semibold text-slate-900 font-display mt-1.5">{collab.title}</h3>
                  <p className="text-sm text-slate-500">{collab.description}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-semibold text-emerald-600">{collab.tasks.filter(task => task.status === 'completed').length} tasks completed</p>
                  <p className="text-xs text-slate-400 mt-0.5">{collab.members.length} members</p>
                </div>
              </div>
            </Card>))}
        </div>)}

      {!loading && tab === 'paused' && (<div className="space-y-3">
          {pausedCollaborations.length === 0 ? <p className="py-16 text-center text-sm text-slate-500">No paused collaborations.</p> : pausedCollaborations.map(collab => <Card key={collab.id} className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <Badge variant="amber" dot>Paused</Badge>
              <h3 className="mt-1 font-semibold text-slate-900">{collab.title}</h3>
              <p className="text-sm text-slate-500 truncate">{collab.description}</p>
            </div>
            <div className="flex gap-2 shrink-0">
              <Button size="sm" variant="outline" onClick={() => navigate('workspace', { collaborationId: collab.id })}>Open</Button>
              {String(collab.lead.id) === String(user?.id) && <Button size="sm" disabled={updatingId === collab.id} onClick={() => changeStatus(collab, 'active')}>Resume</Button>}
            </div>
          </Card>)}
        </div>)}
    </div>);
}
