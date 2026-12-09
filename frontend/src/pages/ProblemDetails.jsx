import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { Avatar, Badge, Button, DifficultyBadge, Modal, ProblemStatusBadge, ProgressBar, SkillTag } from '../components/ui';
import { ArrowLeft, Users, Calendar, Eye, Clock, Bookmark, Share2, MessageSquare, CheckCircle, HandHelping } from 'lucide-react';
import { apiRequest, withUserId } from '../api';
export default function ProblemDetails({ navigate, context }) {
    const { user } = useAuth();
    const userId = user?.id;
    const [problem, setProblem] = useState(null);
    const [similarProblems, setSimilarProblems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [requestStatus, setRequestStatus] = useState(null);
    const [requestLoading, setRequestLoading] = useState(false);
    const [collaborationId, setCollaborationId] = useState(null);
    useEffect(() => {
        setLoading(true);
        setError('');
        setRequestStatus(null);
        if (!context.problemId) {
            setError('Problem not found.');
            setLoading(false);
            return;
        }
        let current = true;
        let latestLoad = 0;
        const loadProblem = (includeDetail = true) => {
            const loadId = ++latestLoad;
            const allProblemsRequest = apiRequest('/problems', { cache: 'no-store' });
            const selectedProblemRequest = includeDetail
                ? apiRequest(`/problems/${context.problemId}`, { cache: 'no-store' })
                : allProblemsRequest.then(problems =>
                    problems.find(item => String(item.id) === String(context.problemId)));
            return Promise.all([
                selectedProblemRequest,
                allProblemsRequest,
                userId ? apiRequest(withUserId(`/collaborations/problems/${context.problemId}/request`, userId)) : Promise.resolve(null),
            ])
            .then(([selected, allProblems, ownRequest]) => {
                if (!current || loadId !== latestLoad) return;
                if (!selected) {
                    setError('Problem not found.');
                    setProblem(null);
                    return;
                }
                setProblem(selected);
                setSimilarProblems(allProblems);
                setRequestStatus(ownRequest?.status ?? null);
                setCollaborationId(ownRequest?.collaborationId ?? null);
            })
            .catch(err => {
                if (current && loadId === latestLoad) setError(err.message);
            })
            .finally(() => {
                if (current && loadId === latestLoad) setLoading(false);
            });
        };
        const refreshProblem = () => {
            setError('');
            loadProblem(false);
        };
        loadProblem();
        window.addEventListener('focus', refreshProblem);
        window.addEventListener('collabhub:problems-updated', refreshProblem);
        return () => {
            current = false;
            window.removeEventListener('focus', refreshProblem);
            window.removeEventListener('collabhub:problems-updated', refreshProblem);
        };
    }, [context.problemId, userId]);
    const [showModal, setShowModal] = useState(false);
    const [showRequestSent, setShowRequestSent] = useState(false);
    const [bookmarked, setBookmarked] = useState(false);
    const [shareCopied, setShareCopied] = useState(false);
    useEffect(() => {
        if (!problem) return;
        try {
            const bookmarks = JSON.parse(localStorage.getItem('collabhub:bookmarks') || '[]');
            setBookmarked(bookmarks.includes(String(problem.id)));
        } catch {
            setError('Unable to read saved problems from this browser.');
        }
    }, [problem]);
    async function sendOffer() {
        if (!user || requestLoading) return;
        setRequestLoading(true);
        setError('');
        try {
            const result = await apiRequest(`/collaborations/problems/${problem.id}/join?user_id=${user.id}`, {
                method: 'POST',
            });
            setRequestStatus(result.status);
            setCollaborationId(result.collaborationId ?? null);
            setShowModal(false);
            if (result.status === 'pending') setShowRequestSent(true);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setRequestLoading(false);
        }
    }
    function toggleBookmark() {
        try {
            const bookmarks = JSON.parse(localStorage.getItem('collabhub:bookmarks') || '[]');
            const nextBookmarks = bookmarked
                ? bookmarks.filter(id => id !== String(problem.id))
                : [...new Set([...bookmarks, String(problem.id)])];
            localStorage.setItem('collabhub:bookmarks', JSON.stringify(nextBookmarks));
            setBookmarked(!bookmarked);
        } catch {
            setError('Unable to save this problem in your browser.');
        }
    }
    async function shareProblem() {
        try {
            await navigator.clipboard.writeText(window.location.href);
            setShareCopied(true);
        } catch {
            setError('Unable to copy the problem link. Check browser clipboard permissions.');
        }
    }
    if (loading) return <p className="p-8 text-center text-sm text-slate-500">Loading problem…</p>;
    if (!problem) return <div className="p-8 text-center"><p role="alert" className="text-sm text-red-700">{error || 'Problem not found.'}</p><Button className="mt-4" onClick={() => navigate('discover')}>Back to Discover</Button></div>;
    const daysLeft = Math.ceil((new Date(problem.deadline).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
    return (<div className="p-6 max-w-5xl mx-auto">
      {error && <p className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-700">{error}</p>}
      {/* Back */}
      <button onClick={() => navigate('discover')} className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-900 transition-colors mb-6 group">
        <ArrowLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform"/>
        Back to Discover
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main content */}
        <div className="lg:col-span-2 space-y-5">
          <div className="bg-white rounded-xl border border-slate-200 p-6">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-3">
                  <ProblemStatusBadge status={problem.status}/>
                  <DifficultyBadge difficulty={problem.difficulty}/>
                  <Badge variant="slate">{problem.type}</Badge>
                </div>
                <h1 className="text-2xl font-bold text-slate-900 font-display leading-snug mb-2">{problem.title}</h1>
                <p className="text-sm text-slate-500">{problem.branch}</p>
              </div>
              <div className="flex gap-2 shrink-0">
                <button aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark problem'} onClick={toggleBookmark} className={`w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center hover:bg-slate-50 transition-colors ${bookmarked ? 'text-indigo-600' : 'text-slate-500'}`}>
                  <Bookmark className={`w-4 h-4 ${bookmarked ? 'fill-current' : ''}`}/>
                </button>
                <button aria-label="Copy problem link" onClick={shareProblem} className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center hover:bg-slate-50 text-slate-500 transition-colors">
                  <Share2 className="w-4 h-4"/>
                </button>
              </div>
            </div>
            {shareCopied && <p className="mb-3 text-xs text-emerald-700">Problem link copied.</p>}

            <div className="flex flex-wrap gap-4 text-sm text-slate-500 pb-4 border-b border-slate-100 mb-5">
              <span className="flex items-center gap-1.5">
                <Users className="w-4 h-4"/>
                {problem.collaboratorsJoined}/{problem.collaboratorsNeeded} helping
              </span>
              <span className="flex items-center gap-1.5">
                <Calendar className="w-4 h-4"/>
                Deadline: {new Date(problem.deadline).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}
                {daysLeft > 0 && <span className="text-amber-600 font-medium ml-1">({daysLeft} days left)</span>}
              </span>
              <span className="flex items-center gap-1.5">
                <Eye className="w-4 h-4"/>
                {problem.views} views
              </span>
              <span className="flex items-center gap-1.5">
                <Clock className="w-4 h-4"/>
                Posted {problem.postedAt}
              </span>
            </div>

            <h2 className="font-semibold text-slate-900 font-display mb-3">About this problem</h2>
            <div className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
              {problem.longDescription || problem.description}
            </div>

            <div className="mt-5">
              <h3 className="text-sm font-semibold text-slate-700 mb-2">Tags</h3>
              <div className="flex flex-wrap gap-1.5">
                {problem.tags.map(tag => <Badge key={tag} variant="slate">{tag}</Badge>)}
              </div>
            </div>
          </div>

          {/* Required skills */}
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h2 className="font-semibold text-slate-900 font-display mb-3">Skills needed</h2>
            <div className="flex flex-wrap gap-2">
              {problem.skills.map((s, i) => <SkillTag key={s} skill={s} index={i}/>)}
            </div>
          </div>

          {/* Posted by */}
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h2 className="font-semibold text-slate-900 font-display mb-4">Problem owner</h2>
            <div className="flex items-center gap-4">
              <Avatar student={problem.postedBy} size="lg"/>
              <div className="flex-1">
                <h3 className="font-semibold text-slate-900 mb-0.5">{problem.postedBy.name}</h3>
                <p className="text-sm text-slate-500">{problem.postedBy.branch} · Year {problem.postedBy.year}</p>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">{problem.postedBy.bio}</p>
              </div>
              <Button variant="outline" size="sm" icon={<MessageSquare className="w-4 h-4"/>} onClick={() => navigate('messages')}>
                Message
              </Button>
            </div>
          </div>
        </div>

        {/* Sidebar */}
        <div className="space-y-4">
          {/* Help card */}
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h3 className="font-semibold text-slate-900 font-display mb-3">Who's helping</h3>
            <div className="mb-3">
              <div className="flex justify-between text-sm mb-1.5">
                <span className="text-slate-600">{problem.collaboratorsJoined} already helping</span>
                <span className="text-slate-600">{problem.collaboratorsNeeded} needed</span>
              </div>
              <ProgressBar value={problem.collaboratorsJoined} max={problem.collaboratorsNeeded} size="md"/>
            </div>
            {problem.status === 'open' || requestStatus === 'pending' || requestStatus === 'accepted' ? (<>
                <p className="text-sm text-slate-500 mb-4">
                  {problem.collaboratorsNeeded - problem.collaboratorsJoined} more{' '}
                  {problem.collaboratorsNeeded - problem.collaboratorsJoined === 1 ? 'person' : 'people'} needed
                </p>
                {String(problem.postedBy.id) === String(user?.id) ? <p className="text-sm text-slate-500">You posted this problem.</p> :
                  requestStatus === 'accepted' ? <div className="space-y-3">
                    <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">Your request was accepted. You are a member.</p>
                    <Button className="w-full" disabled={!collaborationId} onClick={() => navigate('workspace', { collaborationId })}>Open Workspace</Button>
                  </div> :
                  requestStatus === 'pending' ? <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-center">
                    <p className="text-sm font-bold text-amber-900">Request pending</p>
                    <p className="mt-1 text-xs text-amber-800">The problem owner must accept before you can enter the workspace.</p>
                  </div> :
                  requestStatus === 'declined' ? <div className="space-y-2">
                    <p className="text-center text-sm text-slate-600">Your previous request was declined. You may send another.</p>
                    <Button className="w-full" icon={<HandHelping className="w-4 h-4"/>} onClick={() => setShowModal(true)}>Request Again</Button>
                  </div> :
                  user ? <Button className="w-full" icon={<HandHelping className="w-4 h-4"/>} onClick={() => setShowModal(true)}>Request to Join</Button> :
                  <Button className="w-full" onClick={() => navigate('login')}>Sign in to request</Button>}
              </>) : (<Badge variant={problem.status === 'in-progress' ? 'indigo' : 'slate'} dot className="w-full justify-center py-2">
                {problem.status === 'in-progress' ? 'Being solved' : 'Problem solved'}
              </Badge>)}
          </div>

          {/* Stats */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h3 className="font-semibold text-slate-900 font-display">Quick stats</h3>
            {[
            { label: 'Views', value: problem.views },
            { label: 'Offers to help', value: problem.requests },
            { label: 'Days until deadline', value: daysLeft > 0 ? daysLeft : 'Expired' },
        ].map(s => (<div key={s.label} className="flex justify-between text-sm">
                <span className="text-slate-500">{s.label}</span>
                <span className="font-semibold text-slate-900">{s.value}</span>
              </div>))}
          </div>

          {/* Similar problems */}
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h3 className="font-semibold text-slate-900 font-display mb-3">Similar problems</h3>
            {similarProblems.filter(p => String(p.id) !== String(problem.id) && p.type === problem.type).slice(0, 2).map(p => (<button key={p.id} onClick={() => navigate('problem-details', { problemId: p.id })} className="w-full text-left group mb-3 last:mb-0">
                <p className="text-sm font-medium text-slate-800 group-hover:text-indigo-600 transition-colors line-clamp-2 leading-snug">{p.title}</p>
                <p className="text-xs text-slate-400 mt-0.5">{p.branch}</p>
              </button>))}
            {similarProblems.filter(p => String(p.id) !== String(problem.id) && p.type === problem.type).length === 0 && <p className="text-sm text-slate-500">No similar problems found.</p>}
          </div>
        </div>
      </div>

      <Modal open={showModal} onClose={() => setShowModal(false)} title="Join collaboration">
        <div className="space-y-5">
          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-1">Problem</p>
            <h4 className="font-semibold text-slate-900 text-sm leading-snug">{problem.title}</h4>
            <p className="text-xs text-slate-500 mt-1">Posted by {problem.postedBy.name} · {problem.branch}</p>
          </div>
          <p className="text-sm text-slate-600">Your request will be sent to the problem owner. You can enter the workspace only after they accept.</p>
          <div className="flex gap-3 pt-1">
            <Button variant="outline" className="flex-1" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button className="flex-1" loading={requestLoading} icon={<HandHelping className="w-4 h-4"/>} onClick={sendOffer}>
              Send Join Request
            </Button>
          </div>
        </div>
      </Modal>
      <Modal open={showRequestSent} onClose={() => setShowRequestSent(false)} title="Request sent!">
        <div className="space-y-4 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <CheckCircle className="h-7 w-7"/>
          </div>
          <p className="font-semibold text-slate-900">Your request is with the problem owner.</p>
          <p className="text-sm text-slate-600">You’ll be notified when they accept or decline. Workspace access is available only after acceptance.</p>
          <Button className="w-full" onClick={() => setShowRequestSent(false)}>Got it</Button>
        </div>
      </Modal>
    </div>);
}
