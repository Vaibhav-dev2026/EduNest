import { useEffect, useRef, useState } from "react";
import { Room, RoomEvent, Track } from "livekit-client";
import AdminLayout from "../../layouts/AdminLayout";
import TeacherLayout from "../../layouts/TeacherLayout";
import StudentLayout from "../../layouts/StudentLayout";
import PageHeader from "../../components/common/PageHeader";
import Loader from "../../components/common/Loader";
import apiRequest from "../../services/api";
import { getCurrentUser } from "../../services/authService";

function MediaTrack({ track, local }) {
    const containerRef = useRef(null);
    useEffect(() => {
        const element = track.attach();
        if (track.kind === Track.Kind.Video) {
            element.autoplay = true;
            element.playsInline = true;
            element.muted = local;
            element.className = "w-100 rounded";
            element.style.aspectRatio = "16 / 9";
            element.style.objectFit = "cover";
        } else {
            element.autoplay = true;
            element.muted = local;
        }
        containerRef.current?.appendChild(element);
        return () => {
            track.detach(element);
            element.remove();
        };
    }, [track, local]);
    return <div ref={containerRef} className={track.kind === Track.Kind.Audio ? "visually-hidden" : "bg-dark rounded"} />;
}

function normalizeList(response) {
    if (Array.isArray(response)) return response;
    if (Array.isArray(response?.data)) return response.data;
    return [];
}

function LiveClassroom() {
    const user = getCurrentUser() || {};
    const role = String(user.role || "").toLowerCase();
    const canSchedule = ["admin", "institute_owner", "teacher"].includes(role);
    const isAdmin = ["admin", "institute_owner"].includes(role);
    const roomRef = useRef(null);
    const [sessions, setSessions] = useState([]);
    const [courses, setCourses] = useState([]);
    const [batches, setBatches] = useState([]);
    const [teachers, setTeachers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [joiningId, setJoiningId] = useState("");
    const [activeRoom, setActiveRoom] = useState(null);
    const [tracks, setTracks] = useState([]);
    const [microphoneEnabled, setMicrophoneEnabled] = useState(false);
    const [cameraEnabled, setCameraEnabled] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [form, setForm] = useState({
        title: "",
        startAt: "",
        endAt: "",
        courseId: "",
        batchId: "",
        teacherId: ""
    });

    useEffect(() => {
        let mounted = true;
        async function loadPage() {
            try {
                const requests = [apiRequest("/livekit/sessions")];
                if (canSchedule) {
                    requests.push(apiRequest("/courses"), apiRequest("/batches"));
                    if (isAdmin) requests.push(apiRequest("/teachers"));
                }
                const results = await Promise.all(requests);
                if (!mounted) return;
                setSessions(results[0].sessions || []);
                if (canSchedule) {
                    setCourses(normalizeList(results[1]));
                    setBatches(normalizeList(results[2]));
                    if (isAdmin) setTeachers(normalizeList(results[3]));
                }
            } catch (requestError) {
                if (mounted) setError(requestError.message || "Unable to load classroom sessions.");
            } finally {
                if (mounted) setLoading(false);
            }
        }
        loadPage();
        return () => { mounted = false; };
    }, [canSchedule, isAdmin]);

    useEffect(() => () => {
        roomRef.current?.disconnect();
    }, []);

    function updateForm(event) {
        setForm(current => ({ ...current, [event.target.name]: event.target.value }));
    }

    async function scheduleClass(event) {
        event.preventDefault();
        setError("");
        setNotice("");
        setSaving(true);
        try {
            await apiRequest("/livekit/sessions", "POST", {
                ...form,
                startAt: new Date(form.startAt).toISOString(),
                endAt: new Date(form.endAt).toISOString()
            });
            setNotice("Class scheduled.");
            setForm({ title: "", startAt: "", endAt: "", courseId: "", batchId: "", teacherId: "" });
            const result = await apiRequest("/livekit/sessions");
            setSessions(result.sessions || []);
        } catch (requestError) {
            setError(requestError.message || "Unable to schedule the class.");
        } finally {
            setSaving(false);
        }
    }

    async function joinClass(session) {
        setError("");
        setNotice("");
        setJoiningId(String(session._id));
        let room;
        try {
            const credentials = await apiRequest("/livekit/token", "POST", { sessionId: session._id });
            room = new Room({ adaptiveStream: true, dynacast: true });
            room.on(RoomEvent.TrackSubscribed, () => refreshTracks(room));
            room.on(RoomEvent.TrackUnsubscribed, () => refreshTracks(room));
            room.on(RoomEvent.LocalTrackPublished, () => refreshTracks(room));
            room.on(RoomEvent.LocalTrackUnpublished, () => refreshTracks(room));
            room.on(RoomEvent.ParticipantDisconnected, () => refreshTracks(room));
            await room.connect(credentials.serverUrl, credentials.token);
            roomRef.current = room;
            setActiveRoom({ room, session, canPublish: credentials.canPublish === true });
            setMicrophoneEnabled(false);
            setCameraEnabled(false);
            refreshTracks(room);
        } catch (joinError) {
            room?.disconnect();
            setError(joinError.message || "Could not join the class. Check your camera and microphone permissions.");
        } finally {
            setJoiningId("");
        }
    }

    function refreshTracks(room) {
        const all = [];
        for (const publication of room.localParticipant.videoTrackPublications.values()) {
            if (publication.track) all.push({ track: publication.track, local: true });
        }
        for (const publication of room.localParticipant.audioTrackPublications.values()) {
            if (publication.track) all.push({ track: publication.track, local: true });
        }
        for (const participant of room.remoteParticipants.values()) {
            for (const publication of participant.trackPublications.values()) {
                if (publication.track) all.push({ track: publication.track, local: false });
            }
        }
        setTracks(all);
    }

    function leaveClass() {
        roomRef.current?.disconnect();
        roomRef.current = null;
        setActiveRoom(null);
        setTracks([]);
        setMicrophoneEnabled(false);
        setCameraEnabled(false);
    }

    async function toggleMicrophone() {
        const enabled = !microphoneEnabled;
        try {
            await activeRoom.room.localParticipant.setMicrophoneEnabled(enabled);
            setMicrophoneEnabled(enabled);
        } catch (mediaError) {
            setError(mediaError.message || "Unable to change microphone access.");
        }
    }

    async function toggleCamera() {
        const enabled = !cameraEnabled;
        try {
            await activeRoom.room.localParticipant.setCameraEnabled(enabled);
            setCameraEnabled(enabled);
        } catch (mediaError) {
            setError(mediaError.message || "Unable to change camera access.");
        }
    }

    async function endClass(session) {
        setError("");
        try {
            await apiRequest(`/livekit/sessions/${session._id}`, "PATCH");
            setSessions(current => current.map(item => String(item._id) === String(session._id)
                ? { ...item, status: "ended" }
                : item));
            if (String(activeRoom?.session?._id) === String(session._id)) leaveClass();
            setNotice("Class ended.");
        } catch (requestError) {
            setError(requestError.message || "Unable to end this class.");
        }
    }

    const Layout = role === "student" ? StudentLayout : role === "teacher" ? TeacherLayout : AdminLayout;

    return (
        <Layout>
            <PageHeader title="Live Classroom" subtitle="Schedule and join secure institute classes" />
            {error && <div className="alert alert-danger mt-3" role="alert">{error}</div>}
            {notice && <div className="alert alert-success mt-3" role="status">{notice}</div>}

            {activeRoom && (
                <section className="card border-0 shadow-sm mt-4" aria-label="Live class">
                    <div className="card-body">
                        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                            <h2 className="h5 mb-0">{activeRoom.session.title}</h2>
                            <div className="d-flex gap-2">
                                {activeRoom.canPublish && (
                                    <>
                                        <button type="button" className="btn btn-outline-secondary" onClick={toggleMicrophone}>
                                            {microphoneEnabled ? "Mute microphone" : "Enable microphone"}
                                        </button>
                                        <button type="button" className="btn btn-outline-secondary" onClick={toggleCamera}>
                                            {cameraEnabled ? "Turn camera off" : "Enable camera"}
                                        </button>
                                    </>
                                )}
                                <button type="button" className="btn btn-outline-danger" onClick={leaveClass}>Leave class</button>
                            </div>
                        </div>
                        {!activeRoom.canPublish && <p className="small text-muted">You joined in listen-only mode.</p>}
                        <div className="row g-3">
                            {tracks.filter(item => item.track.kind === Track.Kind.Video).map(item => (
                                <div className="col-12 col-md-6" key={`${item.local ? "local" : "remote"}-${item.track.sid}`}>
                                    <MediaTrack track={item.track} local={item.local} />
                                    <small className="text-muted">{item.local ? "You" : "Participant"}</small>
                                </div>
                            ))}
                        </div>
                        {tracks.filter(item => item.track.kind === Track.Kind.Audio).map(item => (
                            <MediaTrack key={`${item.local ? "local" : "remote"}-audio-${item.track.sid}`} track={item.track} local={item.local} />
                        ))}
                        {tracks.every(item => item.track.kind !== Track.Kind.Video) && (
                            <div className="alert alert-info mb-0">Waiting for video participants…</div>
                        )}
                    </div>
                </section>
            )}

            {canSchedule && (
                <section className="card border-0 shadow-sm mt-4">
                    <div className="card-body">
                        <h2 className="h5">Schedule a class</h2>
                        <form className="row g-3" onSubmit={scheduleClass}>
                            <div className="col-12 col-md-6">
                                <label htmlFor="class-title" className="form-label">Class title</label>
                                <input id="class-title" name="title" className="form-control" value={form.title} onChange={updateForm} maxLength="160" required />
                            </div>
                            {isAdmin && (
                                <div className="col-12 col-md-6">
                                    <label htmlFor="class-teacher" className="form-label">Teacher</label>
                                    <select id="class-teacher" name="teacherId" className="form-select" value={form.teacherId} onChange={updateForm} required>
                                        <option value="">Select teacher</option>
                                        {teachers.map(teacher => <option key={teacher._id} value={teacher.teacherId || teacher._id}>{teacher.fullName || `${teacher.firstName || ""} ${teacher.lastName || ""}`.trim() || teacher.email}</option>)}
                                    </select>
                                </div>
                            )}
                            <div className="col-12 col-md-6">
                                <label htmlFor="class-course" className="form-label">Course</label>
                                <select id="class-course" name="courseId" className="form-select" value={form.courseId} onChange={updateForm}>
                                    <option value="">No course</option>
                                    {courses.map(course => <option key={course._id} value={course.courseId || course._id}>{course.courseName || course.name || "Course"}</option>)}
                                </select>
                            </div>
                            <div className="col-12 col-md-6">
                                <label htmlFor="class-batch" className="form-label">Batch</label>
                                <select id="class-batch" name="batchId" className="form-select" value={form.batchId} onChange={updateForm}>
                                    <option value="">No batch</option>
                                    {batches.map(batch => <option key={batch._id} value={batch.batchId || batch._id}>{batch.batchName || batch.name || "Batch"}</option>)}
                                </select>
                                <small className="text-muted">Choose a course or batch so only eligible students can join.</small>
                            </div>
                            <div className="col-12 col-md-6">
                                <label htmlFor="class-start" className="form-label">Starts</label>
                                <input id="class-start" name="startAt" type="datetime-local" className="form-control" value={form.startAt} onChange={updateForm} required />
                            </div>
                            <div className="col-12 col-md-6">
                                <label htmlFor="class-end" className="form-label">Ends</label>
                                <input id="class-end" name="endAt" type="datetime-local" className="form-control" value={form.endAt} onChange={updateForm} required />
                            </div>
                            <div className="col-12">
                                <button type="submit" className="btn btn-primary" disabled={saving}>
                                    {saving ? "Scheduling…" : "Schedule class"}
                                </button>
                            </div>
                        </form>
                    </div>
                </section>
            )}

            <section className="mt-4">
                <h2 className="h5 mb-3">Scheduled and recent classes</h2>
                {loading && <Loader text="Loading classes..." />}
                {!loading && sessions.length === 0 && <div className="alert alert-info">No classes are scheduled for your account.</div>}
                <div className="d-grid gap-3">
                    {sessions.map(session => (
                        <article className="card border-0 shadow-sm" key={session._id}>
                            <div className="card-body d-flex flex-wrap justify-content-between align-items-center gap-3">
                                <div>
                                    <h3 className="h6 mb-1">{session.title}</h3>
                                    <div className="small text-muted">
                                        {session.startAt ? new Date(session.startAt).toLocaleString() : "Time not set"}
                                        {session.endAt ? ` – ${new Date(session.endAt).toLocaleTimeString()}` : ""}
                                    </div>
                                    <span className="badge bg-secondary mt-2">{session.status}</span>
                                </div>
                                <div className="d-flex gap-2">
                                    {session.status !== "ended" && (
                                        <button type="button" className="btn btn-primary" disabled={Boolean(joiningId) || Boolean(activeRoom)} onClick={() => joinClass(session)}>
                                            {joiningId === String(session._id) ? "Connecting…" : "Join class"}
                                        </button>
                                    )}
                                    {canSchedule && session.status !== "ended" && (
                                        <button type="button" className="btn btn-outline-danger" onClick={() => endClass(session)}>End class</button>
                                    )}
                                </div>
                            </div>
                        </article>
                    ))}
                </div>
            </section>
        </Layout>
    );
}

export default LiveClassroom;
