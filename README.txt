CHIPTUNE  -  a small chiptune music maker
==========================================

RUN IT
  Double-click ChipTune.exe. It opens in its own window. Closing the window quits the program.
  (It uses the Microsoft Edge engine that ships with Windows, so nothing needs installing.
  It runs offline, and all your files stay on this PC.)

  If Windows shows "Windows protected your PC", click "More info" and then "Run anyway".
  The program is unsigned, which is normal for home-made programs.

  LINUX: use ChipTune-x86_64.AppImage. Make it executable once (right-click > Properties >
  "Allow executing file as program", or: chmod +x ChipTune-x86_64.AppImage), then double-click it.
  Nothing needs installing, not even FUSE. It opens in its own window when Chrome, Chromium, Edge,
  Brave or Vivaldi is installed, and in a tab of your normal browser otherwise (then closing that
  tab quits it).

  MAC: unzip ChipTune-macos-universal.zip and drag ChipTune.app into Applications. It runs on
  Apple Silicon and Intel Macs with macOS 11 or newer. The app is not signed by an Apple developer,
  so the first time macOS refuses to open it: click Done, then open System Settings > Privacy &
  Security, scroll down and click "Open Anyway" next to ChipTune. (If macOS says the app "is damaged",
  run this once in Terminal instead: xattr -dr com.apple.quarantine /Applications/ChipTune.app)
  It opens in its own window when Chrome, Edge, Brave, Chromium or Vivaldi is installed, and in a
  Safari tab otherwise (then closing that tab quits it).

WHERE YOUR FILES GO (created next to ChipTune.exe, or next to the AppImage on Linux;
  if that folder is read-only, and always on Mac, in Documents/ChipTune instead)
  Projects\          your songs (.chiptune; older .mmproj files open too). Ctrl+S saves here.
  Projects\backups\  the previous version of each song, kept every time you save
  Exports\           rendered .wav files (FILE > EXPORT WAV, or Ctrl+E)
  Samples\           audio files you import to play as instruments
  Soundfonts\        .sf2 / .dls soundfonts you import, or copy in yourself
  Unsaved work is also autosaved every 90 seconds as Projects\_autosave.chiptune.
  settings.json      your preferences (the chosen skin and your instrument folders)

HOW IT WORKS (like FL Studio, but simpler)
  CHANNEL RACK   One row per instrument. Click or drag the 16 step buttons to program drums.
                 The green LED mutes the channel (right-click it to solo). Double-click a name to rename it.
                 + ADD adds a channel; - REMOVE removes the selected one (Ctrl+Z brings it back).
                 Long patterns: the BAR buttons scroll sideways (mouse wheel over them).
  PIANO ROLL     Shows notes for the selected channel in the current pattern.
                 Click to add a note, drag to move it, drag its right edge to resize it, and right-click to delete it.
                 Ctrl+drag selects a box. Arrow keys move or transpose (hold Shift for an octave).
                 Ctrl+C then Ctrl+V pastes right after the copied notes. Use the bottom lane for velocity.
                 CHANGE INSTRUMENT gives notes a different instrument without redrawing them: pick a
                 channel to move the selected notes (or all of this channel's notes in the pattern) there,
                 or click COPY next to it to copy them and keep the originals. Ctrl+Z undoes it.
                 SLIDE notes work like FL Studio's. Turn on SLIDE in the toolbar and new notes become
                 slide notes (drawn see-through, with a triangle at the start); Alt+click any note to
                 switch it between slide and normal. A slide note makes no sound itself: the notes
                 already playing on that channel when it starts bend to its pitch, taking as long as the
                 slide note is, and stay there. With a chord, every note bends by the same amount (from
                 the highest note to the slide note), so the chord keeps its shape. Chain several slide
                 notes over one long note to make it wander.
  PATTERNS       Short loops (1-16 bars). + NEW, - REMOVE, CLONE, RENAME and BARS are in the pattern bar.
                 - REMOVE also takes the pattern's clips out of the playlist; Ctrl+Z brings both back.
  SCROLLING      The piano roll and playlist have scroll bars (drag them, or click the track to jump).
                 You can also drag with the middle mouse button, or use the wheel (Shift = sideways).
  PLAYLIST       Arrange patterns into a song. Click to place the current pattern, drag to move it,
                 right-click to remove it, and double-click to edit it. Click the ruler to choose where SONG playback starts.
  PAT / SONG     PAT loops the current pattern, and SONG plays the playlist.
  INSTRUMENT     Pick a preset, or build your own sound from OSC 1/2, the envelope, the filter,
                 vibrato, pitch sweep, arpeggio and effects. Double-click any slider to reset it.
                 TUNE shifts an instrument by cents. SWEEP IF > makes the pitch sweep happen only on
                 notes at least that long. LINEAR SWEEP glides at a steady rate.

SOUNDS
  8-BIT BASICS   12.5% / 25% / 50% pulse waves, the NES 4-bit triangle, a drawable 32-step wavetable, and chip arpeggios
  CHIP DRUMS     NES-style LFSR noise (white and "metal"), plus pitch-swept triangle kicks and toms
  THRONE ROOM    Slow and echoey: lonely lead, music box, flower pad, organ, tremolo strings,
                 soft piano, choir, heartbeat kick and church bell
  BATTLE KING    Driven and dramatic: fury lead, crunch guitar, power chords, royal brass,
                 timpani, orchestra hit and battle drums
  FROM YOUR SAMPLE  Sample Pulse Lead is matched to Samples\Instrument_Sample.mp3: a 12.5% pulse tuned
                 +25 cents; long notes slide up into pitch and then get a 5 Hz vibrato, short notes stay
                 clean. Also matched to Audio_Sample.mp3:
                 Slide Lead, Chord Stab, Tick Arp (60 Hz tracker arpeggio), Saw Lead, Triangle Bass, Pluck.
  EFFECTS        drive/distortion, bitcrusher (bits + sample-rate crush), echo (with tempo sync), tremolo,
                 a reverb send into a stone "throne room" hall (ROOM sets its size), and filters with envelopes.

INSTRUMENT FOLDERS  (+ ADD in the channel rack)
  The instrument list is sorted into folders: one for each group above, and one for each soundfont in your
  Soundfonts folder. Click a folder to open it, click an instrument to hear it, and double-click it (or press
  ADD) to add it. The search box looks through everything; a soundfont is included once its folder was opened.
  + NEW FOLDER makes a folder of your own. Drag instruments onto it, or select one and use MOVE TO. Your
  folders can mix built-in sounds and soundfont presets, are remembered for every song, and also group the
  PRESET menu in the instrument panel (built-in sounds only). REMOVE deletes only the folder: its instruments
  go back to where they came from.

SAMPLES (YOUR OWN AUDIO)
  Drag audio files (WAV, MP3, OGG, FLAC, M4A) onto the window, or use FILE > IMPORT AUDIO AS INSTRUMENT,
  or + ADD > IMPORT. Each file is copied into the Samples folder and becomes a new channel that
  plays the sound at whatever note you give it. ChipTune detects the pitch and auto-tunes it to the scale.
  In the SAMPLER panel: pick any file in the Samples folder, drag the S / E markers to trim it, turn on
  LOOP (drag L to set where the loop restarts) for sounds that should hold, REVERSE, set the ROOT NOTE,
  or press DETECT PITCH again after trimming. Choose SAMPLE as OSC 1 on any channel to make it a sampler.
  Projects remember which file they use, so keep your samples in the Samples folder.

SOUNDFONTS (.SF2 AND .DLS)
  Drag a .sf2 or .dls file onto the window (or FILE > IMPORT AUDIO / SOUNDFONT). It is copied into the
  Soundfonts folder and a preset list opens: click a preset to hear it, ADD AS CHANNEL (or double-click)
  to add it. Add as many as you like, then DONE. From then on it is a folder in the + ADD list; files you copy
  into the Soundfonts folder yourself show up there too. In the instrument panel's SOUNDFONT section you can switch
  file or preset (the arrows step through presets). FONT ENVELOPE uses the soundfont's own attack/release;
  turn it off to shape notes with the ENVELOPE sliders. Filters, effects, TRANSPOSE/TUNE and the arpeggiator
  all work on soundfont channels. Drum kits (bank 128) put a different drum on each key.
  Tip: Windows includes a General MIDI DLS set: C:\Windows\System32\drivers\gm.dls

IMPORT TRACKER SONGS  (FILE > Import tracker module, the start screen, or drag the file in)
  Opens .mod (ProTracker / Soundtracker), .xm (FastTracker 2), .it (Impulse Tracker) and .ftm (FamiTracker)
  songs as a new project. Each instrument becomes a channel, the song is cut into patterns (repeated parts
  reuse one pattern) laid out in the playlist, and the module's samples are saved as WAV files in Samples\.
  FamiTracker channels become ChipTune's NES pulse, triangle and noise sounds (duty, volume envelope and
  looping arpeggios carried over); its DPCM samples become sampler channels. If an .ftm holds several
  songs, you pick one.
  Carried over: notes, volumes, samples with their loops, speed and tempo changes, pattern jumps and
  breaks, note cut / delay, key-off, and tone portamento (as SLIDE notes).
  Approximated or left out: vibrato, arpeggio and slide effects, panning, sample offsets and pattern loops;
  XM / IT volume envelopes become attack-decay-sustain-release; FDS, N163 and VRC7 sounds use simple
  stand-in waves. The BPM comes from the song's starting speed (one tracker row = one step).

PITCH & SCALE
  TRANSPOSE / TUNE (top bar)  shift the whole song by semitones / cents.
  TRANSPOSE / TUNE (VOICE)    shift one instrument by semitones / cents.
  SCALE (piano roll)          highlights the notes of a key and scale; FIT moves the selected notes
                              (or all of this channel's notes in the pattern) onto the nearest scale note.

SKINS
  EDIT > PREFERENCES (Ctrl+,) picks a skin. The default is Frutiger Aero in the classic black, white,
  yellow and orange colours. Also available: Frutiger Aero Orange, Dark Green, Blue, Light Green,
  Light Purple and Crimson, and Pixel (the classic flat look). Click a skin to preview it, then OK to keep it.
  Scroll bars, buttons and sliders follow the chosen skin.

KEYS
  Space play/stop    Ctrl+S save    Ctrl+Shift+S save as    Ctrl+O open    Ctrl+N new project
  Ctrl+E export WAV  Ctrl+Z undo    Ctrl+Y redo             F5 playlist    F7 piano roll   F1 help
  Ctrl+, preferences
  Z S X D C V G B H N J M (and Q 2 W 3 E R ...) play the selected instrument; PgUp/PgDn change octave.

SOURCE
  The source is Go + HTML/JS (ChipTune-source.zip, or the GitHub repo). To rebuild with Go:
    Windows:  GOOS=windows go build -trimpath -ldflags "-H windowsgui -s -w" -o ChipTune.exe .
    Linux:    CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags "-s -w" -o chiptune-linux .
              go run ./tools/mkappimage -version 1.1.0 -bin chiptune-linux -o ChipTune-x86_64.AppImage
    macOS:    CGO_ENABLED=0 GOOS=darwin GOARCH=arm64 go build -trimpath -ldflags "-s -w" -o ct-mac-arm64 .
              CGO_ENABLED=0 GOOS=darwin GOARCH=amd64 go build -trimpath -ldflags "-s -w" -o ct-mac-amd64 .
              go run ./tools/mkmacapp -version 1.1.0 -out ChipTune-macos-universal.zip ct-mac-arm64 ct-mac-amd64
  tools/mkappimage packs the AppImage itself (no Linux, appimagetool or mksquashfs needed).
  tools/mkmacapp joins both Mac builds into one universal ChipTune.app (no Mac needed).
