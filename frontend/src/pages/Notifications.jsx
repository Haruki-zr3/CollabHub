import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, withUserId } from '../api';
import { Avatar, Button } from '../components/ui';
import { Bell, Users, CheckSquare, MessageSquare, FileText, Settings, Check } from 'lucide-react';

const typeConfig = {
    collaboration: { icon: <Users className="w-4 h-4"/>, color: 'bg-indigo-100 text-indigo-600' },
    task: { icon: <CheckSquare className="w-4 h-4"/>, color: 'bg-emerald-100 text-emerald-600' },
    message: { icon: <MessageSquare className="w-4 h-4"/>, color: 'bg-sky-100 text-sky-600' },
    problem: { icon: <FileText className="w-4 h-4"/>, color: 'bg-violet-100 text-violet-600' },
    system: { icon: <Settings className="w-4 h-4"/>, color: 'bg-slate-100 text-slate-600' },
};

export default function Notifications({ navigate }) {
    const { user } = useAuth();
    const [notifs, setNotifs] = useState([]);
    const [filter, setFilter] = useState('all');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [workingId, setWorkingId] = useState(null);
    const [workingStatus, setWorkingStatus] = useState(null);
    const displayed = filter === 'unread' ? notifs.filter(notification => !notification.read) : notifs;
    const unreadCount = notifs.filter(notification => !notification.read).length;

    useEffect(() => {
        if (!user) {
            setLoading(false);
            return;
        }
        let current = true;
        apiRequest(withUserId('/notifications', user.id))
            .then(items => {
                if (current) setNotifs(items);
            })
            .catch(requestError => {
                if (current) setError(requestError.message);
            })
            .finally(() => {
                if (current) setLoading(false);
            });
        return () => { current = false; };
    }, [user]);

    async function markRead(id) {
        if (!user || notifs.find(notification => notification.id === id)?.read) return;
        try {
            await apiRequest(withUserId(`/notifications/${id}/read`, user.id), { method: 'PATCH' });
            setNotifs(items => items.map(notification => notification.id === id ? { ...notification, read: true } : notification));
            window.dispatchEvent(new Event('collabhub:notifications-updated'));
        } catch (requestError) {
            setError(requestError.message);
        }
    }

    async function markAllRead() {
        if (!user) return;
        try {
            await apiRequest(withUserId('/notifications/read-all', user.id), { method: 'PATCH' });
            setNotifs(items => items.map(notification => ({ ...notification, read: true })));
            window.dispatchEvent(new Event('collabhub:notifications-updated'));
        } catch (requestError) {
            setError(requestError.message);
        }
    }

    async function decideRequest(notification, status) {
        if (!user || workingId !== null) return;
        setWorkingId(notification.id);
        setWorkingStatus(status);
        setError('');
        try {
            const result = await apiRequest(withUserId(`/collaborations/join-requests/${notification.actionData.requestId}/decision`, user.id), {
                method: 'PATCH',
                body: JSON.stringify({ status }),
            });
            setNotifs(items => items.map(item => item.id === notification.id ? {
                ...item,
                read: true,
                actionData: { ...item.actionData, status: result.status, collaborationId: result.collaborationId },
            } : item));
            if (result.status === 'accepted') {
                window.dispatchEvent(new Event('collabhub:problems-updated'));
            }
            window.dispatchEvent(new Event('collabhub:notifications-updated'));
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setWorkingId(null);
            setWorkingStatus(null);
        }
    }

    return (<div className="p-6 max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <p className="text-sm text-slate-500">
            {unreadCount > 0 ? `${unreadCount} unread notification${unreadCount > 1 ? 's' : ''}` : 'All caught up!'}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex bg-slate-100 p-1 rounded-lg gap-0.5">
            {['all', 'unread'].map(value => (<button key={value} onClick={() => setFilter(value)} className={`px-3 py-1.5 rounded-md text-sm font-medium transition-all ${filter === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>
                {value === 'all' ? 'All' : `Unread${unreadCount > 0 ? ` (${unreadCount})` : ''}`}
              </button>))}
          </div>
          {unreadCount > 0 && (<Button variant="ghost" size="sm" onClick={markAllRead} icon={<Check className="w-4 h-4"/>}>
              Mark all read
            </Button>)}
        </div>
      </div>

      {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {loading ? <p className="py-16 text-center text-sm text-slate-500">Loading notifications…</p> :
      displayed.length === 0 ? (<div className="text-center py-20">
          <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 mx-auto mb-4">
            <Bell className="w-8 h-8"/>
          </div>
          <h3 className="font-semibold text-slate-700 font-display">No notifications</h3>
          <p className="text-sm text-slate-500 mt-1">You're all caught up! Check back later.</p>
        </div>) : (<div className="space-y-2">
          {displayed.map(notification => {
                const cfg = typeConfig[notification.type] || typeConfig.system;
                const joinRequest = notification.actionData?.kind === 'join_request' && notification.actionData.status === 'pending';
                const acceptedResult = notification.actionData?.kind === 'join_request_result'
                    && notification.actionData.status === 'accepted'
                    && notification.actionData.collaborationId;
                return (<div key={notification.id} className={`flex items-start gap-4 p-4 rounded-xl transition-all border ${notification.read ? 'border-slate-100 bg-white' : 'border-indigo-100 bg-indigo-50/30'}`} onClick={() => markRead(notification.id)}>
                {notification.avatar ? (<div className="relative shrink-0">
                    <Avatar student={notification.avatar} size="md"/>
                    <div className={`absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full flex items-center justify-center ${cfg.color} border-2 border-white`}>
                      <span className="w-3 h-3">{cfg.icon}</span>
                    </div>
                  </div>) : (<div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${cfg.color}`}>
                    <span className="w-5 h-5">{cfg.icon}</span>
                  </div>)}

                <div className="flex-1 min-w-0">
                  <p className={`text-sm ${notification.read ? 'text-slate-700' : 'text-slate-900 font-medium'}`}>{notification.title}</p>
                  <p className={`text-sm mt-0.5 ${notification.read ? 'text-slate-500' : 'text-slate-600'}`}>{notification.description}</p>
                  <p className="text-xs text-slate-400 mt-1.5">{new Date(notification.timestamp).toLocaleString()}</p>
                  {joinRequest && <div className="mt-3 flex flex-wrap gap-2">
                    <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" loading={workingId === notification.id && workingStatus === 'accepted'} disabled={workingId !== null} onClick={event => { event.stopPropagation(); decideRequest(notification, 'accepted'); }}>
                      Accept & Add to Workspace
                    </Button>
                    <Button size="sm" variant="outline" className="border-rose-200 text-rose-700 hover:bg-rose-50" loading={workingId === notification.id && workingStatus === 'declined'} disabled={workingId !== null} onClick={event => { event.stopPropagation(); decideRequest(notification, 'declined'); }}>
                      Decline
                    </Button>
                  </div>}
                  {acceptedResult && <Button size="sm" className="mt-3" onClick={event => { event.stopPropagation(); navigate('workspace', { collaborationId: notification.actionData.collaborationId }); }}>
                    Open Workspace
                  </Button>}
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {!notification.read && <div className="w-2.5 h-2.5 rounded-full bg-indigo-500 shrink-0"/>}
                </div>
              </div>);
            })}
        </div>)}

      <div className="mt-8 text-center">
        <button onClick={() => navigate('settings')} className="text-sm text-slate-400 hover:text-slate-600 flex items-center gap-1 mx-auto transition-colors">
          <Settings className="w-4 h-4"/>
          Notification preferences
        </button>
      </div>
    </div>);
}
