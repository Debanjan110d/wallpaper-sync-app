"use client";

import { useEffect, useState, useMemo } from "react";
import Header from "../_components/Header";
import FooterSection from "../_components/FooterSection";
import { MessageSquare, ThumbsUp, Send, CheckCircle2, Search, X } from "lucide-react";

interface ReviewItem {
  id: number | string;
  reviewer_name: string;
  rating: number;
  comment: string;
  created_at: string;
  helpfulCount?: number;
}

interface ReviewStats {
  averageRating: number;
  totalReviews: number;
  ratingCounts: { [key: number]: number };
}

export default function ReviewsPage() {
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [stats, setStats] = useState<ReviewStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [filterRating, setFilterRating] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"newest" | "highest" | "lowest">("newest");
  const [helpfulVotes, setHelpfulVotes] = useState<{ [id: string]: boolean }>({});

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formName, setFormName] = useState("");
  const [formRating, setFormRating] = useState(5);
  const [formComment, setFormComment] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);

  useEffect(() => {
    const getReviews = async () => {
      try {
        const apiBase =
          process.env.NEXT_PUBLIC_API_URL || "https://wallpaper-sync-app.vercel.app";
        const targetUrl = `${apiBase.replace(/\/$/, "")}/api/reviews`;

        let res = await fetch(targetUrl);
        if (!res.ok) {
          res = await fetch("https://wallpaper-sync-app.vercel.app/api/reviews");
        }

        if (res.ok) {
          const data = await res.json();
          if (data && Array.isArray(data.reviews)) {
            setReviews(data.reviews);
          }
          if (data && data.stats) {
            setStats(data.stats);
          }
        } else {
          setFetchError(true);
        }
      } catch {
        setFetchError(true);
      } finally {
        setLoading(false);
      }
    };

    getReviews();
  }, []);

  const handleHelpfulVote = (id: string | number) => {
    const key = String(id);
    setHelpfulVotes((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    const newReview: ReviewItem = {
      id: "web-" + Date.now(),
      reviewer_name: formName.trim() || "Desktop User",
      rating: formRating,
      comment: formComment.trim(),
      created_at: new Date().toISOString(),
      helpfulCount: 0,
    };

    try {
      const apiBase =
        process.env.NEXT_PUBLIC_API_URL || "https://wallpaper-sync-app.vercel.app";
      await fetch(`${apiBase.replace(/\/$/, "")}/api/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reviewer_name: newReview.reviewer_name,
          rating: newReview.rating,
          comment: newReview.comment,
        }),
      });
    } catch {
      // Optimistically reflect submission
    }

    setReviews((prev) => [newReview, ...prev]);
    setStats((prev) => {
      const base = prev || {
        averageRating: 0,
        totalReviews: 0,
        ratingCounts: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
      };
      const newTotal = base.totalReviews + 1;
      const newCounts = { ...base.ratingCounts };
      newCounts[formRating] = (newCounts[formRating] || 0) + 1;
      const sum = Object.entries(newCounts).reduce(
        (acc, [stars, count]) => acc + Number(stars) * count,
        0
      );
      return {
        totalReviews: newTotal,
        averageRating: newTotal > 0 ? sum / newTotal : 0,
        ratingCounts: newCounts,
      };
    });

    setIsSubmitting(false);
    setSubmitSuccess(true);
    setTimeout(() => {
      setSubmitSuccess(false);
      setIsModalOpen(false);
      setFormName("");
      setFormComment("");
      setFormRating(5);
    }, 1500);
  };

  const displayedReviews = useMemo(() => {
    return reviews
      .filter((r) => {
        if (filterRating !== null && r.rating !== filterRating) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          return (
            (r.reviewer_name || "").toLowerCase().includes(q) ||
            (r.comment || "").toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "highest") return b.rating - a.rating;
        if (sortBy === "lowest") return a.rating - b.rating;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
  }, [reviews, filterRating, searchQuery, sortBy]);

  return (
    <>
      <Header />
      <main className="section">
        <div className="container" style={{ maxWidth: "960px" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-end",
              flexWrap: "wrap",
              gap: "16px",
              marginBottom: "32px",
            }}
          >
            <div>
              <span className="eyebrow">Community Feedback</span>
              <h1
                style={{
                  fontSize: "clamp(1.9rem, 3.6vw, 2.6rem)",
                  fontWeight: 700,
                  letterSpacing: "-0.03em",
                  margin: "0 0 8px",
                }}
              >
                User Ratings &amp; Reviews
              </h1>
              <p className="sectionSub">
                Submitted directly from desktop users and visitors via the Wallpaper Sync feedback API.
              </p>
            </div>

            <button
              type="button"
              className="btn btnPrimary"
              onClick={() => setIsModalOpen(true)}
            >
              <MessageSquare size={15} />
              <span>Write a Review</span>
            </button>
          </div>

          {stats && stats.totalReviews > 0 && (
            <div
              className="releaseCard"
              style={{
                marginBottom: "28px",
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                gap: "28px",
                alignItems: "center",
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: "0.75rem",
                    color: "var(--muted)",
                    textTransform: "uppercase",
                    letterSpacing: "0.08em",
                    fontWeight: 600,
                  }}
                >
                  Average Score
                </div>
                <div style={{ display: "flex", alignItems: "baseline", gap: "8px", marginTop: "6px" }}>
                  <span style={{ fontSize: "2.8rem", fontWeight: 700, lineHeight: 1 }}>
                    {stats.averageRating.toFixed(1)}
                  </span>
                  <span style={{ fontSize: "1.1rem", color: "var(--muted2)" }}>/ 5.0</span>
                </div>
                <div style={{ fontSize: "0.85rem", color: "var(--muted)", marginTop: "8px" }}>
                  {stats.totalReviews} recorded review{stats.totalReviews === 1 ? "" : "s"}
                </div>
              </div>

              <div style={{ display: "grid", gap: "8px" }}>
                {[5, 4, 3, 2, 1].map((star) => {
                  const count = stats.ratingCounts[star] || 0;
                  const percent =
                    stats.totalReviews > 0 ? (count / stats.totalReviews) * 100 : 0;
                  const isSelected = filterRating === star;
                  return (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setFilterRating(isSelected ? null : star)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                        padding: "4px 8px",
                        borderRadius: "6px",
                        border: "none",
                        background: isSelected
                          ? "rgba(232, 155, 91, 0.14)"
                          : "transparent",
                        color: "var(--fg)",
                        cursor: "pointer",
                        fontSize: "0.84rem",
                      }}
                    >
                      <span style={{ width: "34px", textAlign: "left", fontWeight: 600 }}>
                        {star} ★
                      </span>
                      <div
                        style={{
                          flex: 1,
                          height: "8px",
                          background: "rgba(255, 255, 255, 0.08)",
                          borderRadius: "4px",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: `${percent}%`,
                            height: "100%",
                            background: "var(--accent)",
                          }}
                        />
                      </div>
                      <span
                        style={{
                          width: "28px",
                          textAlign: "right",
                          color: "var(--muted2)",
                          fontSize: "0.8rem",
                        }}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Filter Bar */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "12px",
              marginBottom: "20px",
            }}
          >
            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => setFilterRating(null)}
                className="btn"
                style={{
                  padding: "6px 12px",
                  fontSize: "0.8rem",
                  background:
                    filterRating === null
                      ? "var(--accent)"
                      : "rgba(255, 255, 255, 0.04)",
                  color: filterRating === null ? "#090a0d" : "var(--muted)",
                  border: "1px solid var(--border)",
                }}
              >
                All ({reviews.length})
              </button>
              {[5, 4, 3, 2, 1].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setFilterRating(filterRating === s ? null : s)}
                  className="btn"
                  style={{
                    padding: "6px 12px",
                    fontSize: "0.8rem",
                    background:
                      filterRating === s
                        ? "var(--accent)"
                        : "rgba(255, 255, 255, 0.04)",
                    color: filterRating === s ? "#090a0d" : "var(--muted)",
                    border: "1px solid var(--border)",
                  }}
                >
                  {s} ★
                </button>
              ))}
            </div>

            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <div style={{ position: "relative" }}>
                <Search
                  size={14}
                  style={{
                    position: "absolute",
                    left: "10px",
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: "var(--muted2)",
                  }}
                />
                <input
                  type="text"
                  placeholder="Search feedback..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    padding: "7px 12px 7px 32px",
                    background: "var(--surface)",
                    border: "1px solid var(--border-strong)",
                    borderRadius: "var(--radius-md)",
                    color: "var(--fg)",
                    fontSize: "0.85rem",
                    width: "190px",
                  }}
                />
              </div>

              <select
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as "newest" | "highest" | "lowest")
                }
                style={{
                  padding: "7px 12px",
                  background: "var(--surface)",
                  border: "1px solid var(--border-strong)",
                  borderRadius: "var(--radius-md)",
                  color: "var(--fg)",
                  fontSize: "0.85rem",
                }}
              >
                <option value="newest">Newest first</option>
                <option value="highest">Highest rating</option>
                <option value="lowest">Lowest rating</option>
              </select>
            </div>
          </div>

          <div style={{ display: "grid", gap: "12px" }}>
            {loading ? (
              <div
                className="releaseCard"
                style={{ textAlign: "center", color: "var(--muted)" }}
              >
                Loading live feedback...
              </div>
            ) : fetchError && reviews.length === 0 ? (
              <div
                className="releaseCard"
                style={{ textAlign: "center", color: "var(--muted)" }}
              >
                Unable to reach the reviews API right now. You can still submit feedback above or try again shortly.
              </div>
            ) : displayedReviews.length > 0 ? (
              displayedReviews.map((r) => {
                const isVoted = helpfulVotes[String(r.id)] || false;
                return (
                  <article
                    key={r.id}
                    className="releaseCard"
                    style={{ padding: "20px 24px" }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        gap: "12px",
                        flexWrap: "wrap",
                        marginBottom: "10px",
                      }}
                    >
                      <div>
                        <strong style={{ fontSize: "0.98rem", color: "var(--fg)" }}>
                          {r.reviewer_name || "Desktop User"}
                        </strong>
                        <div style={{ fontSize: "0.78rem", color: "var(--muted2)", marginTop: "2px" }}>
                          {new Date(r.created_at).toLocaleDateString("en-US", {
                            year: "numeric",
                            month: "short",
                            day: "numeric",
                          })}
                        </div>
                      </div>

                      <div style={{ color: "var(--accent)", fontSize: "0.95rem", letterSpacing: "2px" }}>
                        {"★".repeat(Math.max(1, Math.min(5, r.rating)))}
                      </div>
                    </div>

                    <p
                      style={{
                        margin: "0 0 12px",
                        fontSize: "0.94rem",
                        lineHeight: 1.6,
                        color: "var(--muted)",
                      }}
                    >
                      {r.comment || "No written comment provided."}
                    </p>

                    <button
                      type="button"
                      onClick={() => handleHelpfulVote(r.id)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        background: isVoted
                          ? "rgba(232, 155, 91, 0.14)"
                          : "transparent",
                        border: isVoted
                          ? "1px solid var(--accent)"
                          : "1px solid var(--border)",
                        borderRadius: "6px",
                        padding: "5px 10px",
                        color: isVoted ? "var(--accent)" : "var(--muted2)",
                        fontSize: "0.78rem",
                        cursor: "pointer",
                      }}
                    >
                      <ThumbsUp size={12} />
                      <span>{isVoted ? "Helpful (1)" : "Helpful"}</span>
                    </button>
                  </article>
                );
              })
            ) : (
              <div
                className="releaseCard"
                style={{ textAlign: "center", color: "var(--muted)" }}
              >
                No reviews match the current filter.
              </div>
            )}
          </div>
        </div>
      </main>

      {isModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 300,
            background: "rgba(9, 10, 13, 0.85)",
            backdropFilter: "blur(8px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
          }}
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="releaseCard"
            style={{
              maxWidth: "480px",
              width: "100%",
              position: "relative",
              background: "#12151d",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              aria-label="Close modal"
              style={{
                position: "absolute",
                top: "16px",
                right: "16px",
                background: "transparent",
                border: "1px solid var(--border)",
                borderRadius: "6px",
                width: "30px",
                height: "30px",
                color: "var(--muted)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
              }}
            >
              <X size={15} />
            </button>

            {submitSuccess ? (
              <div style={{ textAlign: "center", padding: "24px 0" }}>
                <CheckCircle2 size={36} color="#4ade80" style={{ margin: "0 auto 12px" }} />
                <h3 style={{ margin: "0 0 6px", fontSize: "1.15rem" }}>Review Submitted</h3>
                <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--muted)" }}>
                  Thanks for sharing your experience.
                </p>
              </div>
            ) : (
              <form onSubmit={handleReviewSubmit} style={{ display: "grid", gap: "14px" }}>
                <h3 style={{ margin: 0, fontSize: "1.2rem" }}>Write a Review</h3>

                <div>
                  <label style={{ display: "block", fontSize: "0.8rem", color: "var(--muted)", marginBottom: "6px" }}>
                    Rating
                  </label>
                  <div style={{ display: "flex", gap: "6px" }}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setFormRating(star)}
                        style={{
                          background: "transparent",
                          border: "none",
                          color: star <= formRating ? "var(--accent)" : "var(--muted2)",
                          fontSize: "1.6rem",
                          cursor: "pointer",
                          padding: 0,
                        }}
                      >
                        ★
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "0.8rem", color: "var(--muted)", marginBottom: "6px" }}>
                    Name or Handle
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Alex"
                    style={{
                      width: "100%",
                      padding: "9px 12px",
                      background: "var(--bg)",
                      border: "1px solid var(--border-strong)",
                      borderRadius: "var(--radius-md)",
                      color: "var(--fg)",
                      fontSize: "0.9rem",
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "0.8rem", color: "var(--muted)", marginBottom: "6px" }}>
                    Feedback
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={formComment}
                    onChange={(e) => setFormComment(e.target.value)}
                    placeholder="Share how Wallpaper Sync performs on your setup..."
                    style={{
                      width: "100%",
                      padding: "9px 12px",
                      background: "var(--bg)",
                      border: "1px solid var(--border-strong)",
                      borderRadius: "var(--radius-md)",
                      color: "var(--fg)",
                      fontSize: "0.9rem",
                      resize: "vertical",
                    }}
                  />
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", marginTop: "4px" }}>
                  <button
                    type="button"
                    className="btn btnGhost"
                    onClick={() => setIsModalOpen(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btnPrimary"
                    disabled={isSubmitting}
                  >
                    <Send size={14} />
                    <span>{isSubmitting ? "Submitting..." : "Submit Review"}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      <hr className="hr" />
      <FooterSection />
    </>
  );
}
