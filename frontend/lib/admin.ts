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
