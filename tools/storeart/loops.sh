#!/bin/sh
# The store page's loops (STORE_PAGE.md, ARCHIVE 15zo), cut from the clips that
# `TRAILER_SET=loops [TRAILER_LANG=de] npm run trailer -w @bollfort/storeart -- record` renders frame
# by frame, at High graphics, into trailer-build/frames/loops/<lang>/clips/ (a clip filmed live,
# slowed, is sped up again, as the trailer's cut does).
#
# Each loop is cut once and written twice (2026-12-04, the user's):
# - an MP4, H.264 at 1170 px wide and 60 frames a second, BT.709: Valve takes MP4 and WEBM in the
#   description now, recommends 1170 px for its 780-pixel column on dense screens, and asks for
#   the colour space; at most 12 seconds an animation;
# - a GIF, the fallback should Steam not loop a video as it does a GIF, GIF_W wide (616 px) with a
#   palette of its own. Valve: under 5 MB an image, under 15 MB the images of a description
#   together; each kept under 4.7 MB, in case 5 MB means 5,000,000 bytes. At 780 px, the column
#   itself, the six came to 17.5 MB and two to over 5 MB each; at 616, 11.6 MB, the largest 4.68
#   (2026-12-04). The six MP4s are 8.7 MB.
#
#   sh tools/storeart/loops.sh [clips root] [out dir]
#
# The defaults remake the chosen set in assets/store/description/.
set -eu
ROOT="${1:-trailer-build/frames/loops}"
OUT="${2:-assets/store/description}"
VIDEO_W=1170
GIF_W="${GIF_W:-616}"
mkdir -p "$OUT"

# A clip's moment and slowing, from the moments.json its recording wrote.
entry() { tr -d '\n ' < "$1/moments.json" | grep -o "\"$2\":{[^}]*}"; }

report() {
  printf '%-30s %5.2f MB\n' "$(basename "$1")" "$(awk "BEGIN{print $(wc -c < "$1")/1048576}")"
}

# write FILM CORE NAME FPS COLOURS: the cut CORE (a filter graph from [0:v] to [v], at 60 frames a
# second and the film's own size) as NAME.mp4 and NAME.gif, the GIF at FPS with COLOURS.
write() {
  ffmpeg -nostdin -v error -y -i "$1" -filter_complex \
    "$2;[v]scale=$VIDEO_W:-2:flags=lanczos:out_color_matrix=bt709,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709[o]" -map "[o]" \
    -c:v libx264 -preset slow -crf 18 -profile:v high -r 60 \
    -color_primaries bt709 -color_trc bt709 -colorspace bt709 -movflags +faststart -an \
    "$OUT/$3.mp4"
  report "$OUT/$3.mp4"
  ffmpeg -nostdin -v error -y -i "$1" -filter_complex \
    "$2;[v]fps=$4,scale=$GIF_W:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=$5:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle" \
    -loop 0 "$OUT/$3.gif"
  report "$OUT/$3.gif"
}

# clip LANG CLIP OUT FROM LENGTH FPS COLOURS: LENGTH seconds from FROM seconds after the moment.
clip() {
  clips="$ROOT/$1/clips"
  m=$(entry "$clips" "$2" | sed 's/.*"moment":\([0-9.]*\).*/\1/')
  k=$(entry "$clips" "$2" | grep -o '"slow":[0-9.]*' | cut -d: -f2 || true)
  k=${k:-1}
  start=$(awk "BEGIN{s=$m+($4); if (s<0) s=0; print s}")
  write "$clips/$2.mkv" \
    "[0:v]setpts=$k*PTS,fps=60,trim=start=$start:duration=$5,setpts=PTS-STARTPTS[v]" "$3" "$6" "$7"
}

# seamless LANG CLIP OUT START LENGTH FADE FPS COLOURS: LENGTH seconds from START, its last FADE
# seconds crossfaded into its own first frames, so the end runs back into the start (ARCHIVE
# 15zo). The clip is filmed with `&timer=0`: a countdown jumping back would give the seam away.
seamless() {
  total=$(awk "BEGIN{print $5+$6}")
  offset=$(awk "BEGIN{print $5-$6}")
  write "$ROOT/$1/clips/$2.mkv" \
    "[0:v]fps=60,trim=start=$4:duration=$total,setpts=PTS-STARTPTS,split[p][q];[p]trim=start=$6,setpts=PTS-STARTPTS[a];[q]trim=duration=$6,setpts=PTS-STARTPTS[b];[a][b]xfade=transition=fade:duration=$6:offset=$offset[v]" \
    "$3" "$7" "$8"
}

# The user's choice (2026-11-06): one loop for each stage of a round, and the towers; the
# campaign's ship sinking added (2026-12-04), numbered in the description's order; the cannons in
# Medieval, the default look, and the towers as the Lightning Tower against the Frost Cannon in
# Noir, late in the combat so the ice already lies (2026-12-04, the user's).
clip en cannons-medieval 1-place-cannons 0.2 2.6 20 256
seamless en combat-cartoon-d 2-combat 0.6 4.5 0.6 16 224
clip en seal-sports 3-rebuild -1.5 4.5 20 256
clip en campaign-sunk-pirates 4-campaign -2.5 4.0 16 224
clip en wipe-christmas-halloween 5-change-of-look-en -1.0 3.0 20 256
clip de wipe-christmas-halloween 5-change-of-look-de -1.0 3.0 20 256
clip en tower-lightning-frost-noir 6-special-towers 5.8 3.2 12 128
