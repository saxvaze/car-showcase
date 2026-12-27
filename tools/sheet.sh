#!/bin/zsh
# sheet.sh out.jpg cols a.jpg b.jpg ...  -> contact sheet, each picture 960 wide
out=$1; cols=$2; shift 2
if which ffmpeg >/dev/null; then n=$#; rows=$(( (n + cols - 1) / cols )); args=(); lay=(); i=0; f=""; for p in "$@"; do args+=(-i "$p"); f+="[$i:v]scale=960:540:force_original_aspect_ratio=decrease,pad=960:540[v$i];"; lay+=("$(( (i % cols) * 960 ))_$(( (i / cols) * 540 ))"); i=$((i+1)); done; ins=""; for ((j=0;j<n;j++)); do ins+="[v$j]"; done; ffmpeg -v error -y "${args[@]}" -filter_complex "$f${ins}xstack=inputs=${n}:layout=${(j:|:)lay}:fill=black" -frames:v 1 -q:v 3 "$out"; fi
