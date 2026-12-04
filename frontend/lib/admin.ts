import { getToken } from "./auth";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

export interface AdminMovie {
  id: number;
  title: string;
  genre: string;
  year: number;
  rating: number;
  runtime: number;
  description: string;
  poster_url: string;
  video_url: string | null;
  director: string;
}

function authHeaders() {
  return { Authorization: `Bearer ${getToken()}` };
}

export async function fetchAdminMovies(): Promise<AdminMovie[]> {
  const res = await fetch(`${API_URL}/movies`, { cache: "no-store" });
  if (!res.ok) throw new Error("Could not load movies. Is the backend running?");
  return res.json();
}

/** Create or update a movie. Sends multipart form data so a poster image
 *  file can be uploaded; when editing, _method=PUT is used because
 *  browsers cannot send files with a real PUT request. */
export async function saveAdminMovie(
  form: FormData,
  movieId?: number
): Promise<AdminMovie> {
  const isEdit = typeof movieId === "number";
  if (isEdit) form.append("_method", "PUT");
  const res = await fetch(
    isEdit ? `${API_URL}/admin/movies/${movieId}` : `${API_URL}/admin/movies`,
    { method: "POST", headers: authHeaders(), body: form }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Saving the movie failed.");
  return data;
}

export async function deleteAdminMovie(movieId: number) {
  const res = await fetch(`${API_URL}/admin/movies/${movieId}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error("Deleting the movie failed.");
}

export interface AdminUser {
  id: number;
  name: string;
  email: string;
  role: string;
  avatar_url?: string | null;
  created_at: string;
  active_subscription?: { plan?: { name: string } | null } | null;
}

export async function fetchAdminUsers(): Promise<AdminUser[]> {
  const res = await fetch(`${API_URL}/admin/users`, {
    headers: authHeaders(),
    cache: "no-store",
  });
  if (!res.ok) throw new Error("Could not load users.");
  return res.json();
}

export async function updateAdminUserRole(userId: number, role: string) {
  const res = await fetch(`${API_URL}/admin/users/${userId}/role`, {
    method: "PATCH",
    headers: { ...authHeaders(), "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ role }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Changing the role failed.");
}

export async function deleteAdminUser(userId: number) {
  const res = await fetch(`${API_URL}/admin/users/${userId}`, {
    method: "DELETE",
    headers: { ...authHeaders(), Accept: "application/json" },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Deleting the user failed.");
}

export interface AdminCategory {
  id: number | null;
  name: string;
  movies_count: number;
}

export async function fetchAdminCategories(): Promise<AdminCategory[]> {
  const res = await fetch(`${API_URL}/admin/categories`, {
    headers: authHeaders(),
    cache: "no-store",
  });
  if (!res.ok) throw new Error("Could not load categories.");
  return res.json();
}

export async function createAdminCategory(name: string): Promise<AdminCategory> {
  const res = await fetch(`${API_URL}/admin/categories`, {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ name }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Adding the category failed.");
  return data;
}

export async function deleteAdminCategory(categoryId: number) {
  const res = await fetch(`${API_URL}/admin/categories/${categoryId}`, {
    method: "DELETE",
    headers: { ...authHeaders(), Accept: "application/json" },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Deleting the category failed.");
}

export async function renameAdminGenre(from: string, to: string): Promise<{ updated: number; genre: string }> {
  const res = await fetch(`${API_URL}/admin/genres/rename`, {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ from, to }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Renaming the category failed.");
  return data;
}

export interface SrtCue {
  start: string;
  end: string;
  zh: string;
  km: string;
}

/** Download a video file from a direct link on another website and
 *  attach it to an existing movie as its video. */
export async function importAdminVideo(
  url: string,
  movieId: number
): Promise<{ message: string }> {
  const res = await fetch(`${API_URL}/admin/import-video`, {
    method: "POST",
    headers: {
      ...authHeaders(),
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ url, movie_id: movieId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "The download failed.");
  return data;
}

/** Translate an uploaded Chinese .srt subtitle file to Khmer. */
export async function translateAdminSrt(
  file: File,
  lang: string = "zh"
): Promise<{ cues: SrtCue[]; srt: string }> {
  const form = new FormData();
  form.append("subtitle", file);
  form.append("lang", lang);
  const res = await fetch(`${API_URL}/admin/translate-srt`, {
    method: "POST",
    headers: authHeaders(),
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Translation failed.");
  return data;
}

export interface DubJob {
  id: string;
  status: "running" | "done" | "error";
  step: string;
  detail?: string;
  log?: string;
  video_url?: string | null;
  audio_url?: string | null;
  clips?: { url: string; start: number; end: number; score: number }[];
  file_path?: string;
  file_name?: string;
  file_size?: number;
}

/** Start the one-process Khmer dub (download -> translate -> voice ->
 *  mix -> attach). Runs in the background; poll fetchDubJob. */
export async function startDubJob(
  url: string,
  movieId: number,
  seconds: number,
  lang: string = "zh",
  quality: number = 1080
): Promise<DubJob> {
  const res = await fetch(`${API_URL}/admin/dub-jobs`, {
    method: "POST",
    headers: {
      ...authHeaders(),
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ url, movie_id: movieId, seconds, lang, quality }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Could not start the dub job.");
  return data;
}

/** Start the Khmer dub for a video file the user already has (an
 *  uploaded file, or a path on this Mac for very large files). The
 *  subtitle file is optional - without it the tool makes subtitles
 *  from the sound itself. */
export async function startLocalDubJob(
  movieId: number,
  seconds: number,
  lang: string,
  opts: { videoFile?: File | null; videoPath?: string; srtFile?: File | null }
): Promise<DubJob> {
  const form = new FormData();
  form.append("movie_id", String(movieId));
  form.append("seconds", String(seconds));
  form.append("lang", lang);
  if (opts.videoFile) form.append("video", opts.videoFile);
  if (opts.videoPath) form.append("video_path", opts.videoPath);
  if (opts.srtFile) form.append("subtitle", opts.srtFile);
  const res = await fetch(`${API_URL}/admin/dub-jobs/local`, {
    method: "POST",
    headers: authHeaders(),
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Could not start the dub job.");
  return data;
}

/** Start a video cut (clip for Facebook / YouTube) from a video file
 *  the user already has. Poll fetchCutJob for the result. */
export async function startCutJob(opts: {
  videoFile?: File | null;
  videoPath?: string;
  start: string;
  end: string;
  aspect: string;
  mode?: string;
  count?: number;
  length?: number;
}): Promise<DubJob> {
  const form = new FormData();
  form.append("start", opts.start || "0");
  if (opts.end) form.append("end", opts.end);
  form.append("aspect", opts.aspect);
  if (opts.mode) form.append("mode", opts.mode);
  if (opts.count) form.append("count", String(opts.count));
  if (opts.length) form.append("length", String(opts.length));
  if (opts.videoFile) form.append("video", opts.videoFile);
  if (opts.videoPath) form.append("video_path", opts.videoPath);
  const res = await fetch(`${API_URL}/admin/cut-jobs`, {
    method: "POST",
    headers: authHeaders(),
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Could not start the cut job.");
  return data;
}

export async function fetchCutJob(id: string): Promise<DubJob> {
  const res = await fetch(`${API_URL}/admin/cut-jobs/${id}`, {
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Could not read the job status.");
  return data;
}

/** Download a video from a website/app link into a folder on this
 *  Mac. Poll fetchDownloadJob for the saved file's path. */
export async function startDownloadJob(
  url: string,
  quality: number = 1080,
  folder: string = ""
): Promise<DubJob> {
  const res = await fetch(`${API_URL}/admin/download-jobs`, {
    method: "POST",
    headers: {
      ...authHeaders(),
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ url, quality, folder }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Could not start the download.");
  return data;
}

export async function fetchDownloadJob(id: string): Promise<DubJob> {
  const res = await fetch(`${API_URL}/admin/download-jobs/${id}`, {
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Could not read the job status.");
  return data;
}

export interface AnimationLine {
  voice: "male" | "female";
  text: string;
  scene: number;
}

/** AI Animation: story lines + one picture per scene -> a vertical
 *  video spoken with the saved Khmer voices. The form carries the
 *  lines as JSON plus scene1..scene6 files or scene_path fields.
 *  Poll fetchAnimationJob for progress and the finished video URL. */
export async function startAnimationJob(form: FormData): Promise<DubJob> {
  const res = await fetch(`${API_URL}/admin/animation-jobs`, {
    method: "POST",
    headers: { ...authHeaders(), Accept: "application/json" },
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Could not start the animation.");
  return data;
}

export async function fetchAnimationJob(id: string): Promise<DubJob> {
  const res = await fetch(`${API_URL}/admin/animation-jobs/${id}`, {
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Could not read the job status.");
  return data;
}

export interface VoiceProfile {
  gender: string;
  url: string | null;
}

/** The saved Khmer voice profiles the dub/animation tools clone,
 *  with playable URLs so the admin can listen before choosing. */
export async function fetchVoiceProfiles(): Promise<VoiceProfile[]> {
  const res = await fetch(`${API_URL}/admin/voice-profiles`, {
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => []);
  if (!res.ok) throw new Error("Could not load the voice profiles.");
  return data;
}

/** Video Joiner: put several clips together into ONE full video.
 *  The form carries videos[] uploads and/or a paths field (one Mac
 *  path per line). Poll fetchJoinJob for the finished video URL. */
export async function startJoinJob(form: FormData): Promise<DubJob> {
  const res = await fetch(`${API_URL}/admin/join-jobs`, {
    method: "POST",
    headers: { ...authHeaders(), Accept: "application/json" },
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Could not start the join.");
  return data;
}

export async function fetchJoinJob(id: string): Promise<DubJob> {
  const res = await fetch(`${API_URL}/admin/join-jobs/${id}`, {
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Could not read the job status.");
  return data;
}

export interface KhmerVideo {
  job_id: string;
  movie_id: number | null;
  movie_title: string;
  source: string;
  seconds: number;
  video_url: string;
  size: number;
  created_at: string;
  attached_to: string | null;
}

/** The library of finished Khmer dubs (preview + attach to a movie). */
export async function fetchKhmerVideos(): Promise<KhmerVideo[]> {
  const res = await fetch(`${API_URL}/admin/khmer-videos`, {
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Could not load the Khmer videos.");
  return data.videos ?? [];
}

export async function attachKhmerVideo(jobId: string, movieId: number): Promise<string> {
  const res = await fetch(`${API_URL}/admin/khmer-videos/attach`, {
    method: "POST",
    headers: {
      ...authHeaders(),
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ job_id: jobId, movie_id: movieId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Could not attach the video.");
  return data.message ?? "Attached";
}

export interface KhmerAudio {
  job_id: string;
  title: string;
  lang: string;
  audio_url: string;
  size: number;
  created_at: string;
}

/** Audio translator: upload an audio file (or give its Mac path);
 *  its speech becomes a Khmer voice MP3. Poll fetchAudioJob. */
export async function startAudioJob(opts: {
  audioFile?: File | null;
  audioPath?: string;
  lang: string;
}): Promise<DubJob> {
  const form = new FormData();
  form.append("lang", opts.lang);
  if (opts.audioFile) form.append("audio", opts.audioFile);
  if (opts.audioPath) form.append("audio_path", opts.audioPath);
  const res = await fetch(`${API_URL}/admin/audio-jobs`, {
    method: "POST",
    headers: authHeaders(),
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Could not start the audio job.");
  return data;
}

export async function fetchAudioJob(id: string): Promise<DubJob> {
  const res = await fetch(`${API_URL}/admin/audio-jobs/${id}`, {
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Could not read the job status.");
  return data;
}

/** The finished Khmer audio list. */
export async function fetchKhmerAudios(): Promise<KhmerAudio[]> {
  const res = await fetch(`${API_URL}/admin/khmer-audios`, {
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Could not load the Khmer audios.");
  return data.audios ?? [];
}

/** Clear a finished dub job: removes it from its movie (if still
 *  attached) and deletes all of its files. */
export async function deleteDubJob(id: string): Promise<string> {
  const res = await fetch(`${API_URL}/admin/dub-jobs/${id}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Could not clear the video.");
  return data.message ?? "Cleared";
}

export async function fetchDubJob(id: string): Promise<DubJob> {
  const res = await fetch(`${API_URL}/admin/dub-jobs/${id}`, {
    headers: authHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Could not read the job status.");
  return data;
}
