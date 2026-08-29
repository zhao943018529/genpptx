on run argv
    if (count of argv) is not 2 then error "Expected input PPTX and output PDF paths"

    set inputPath to item 1 of argv
    set outputPath to item 2 of argv
    set outputFile to (POSIX file outputPath) as text

    tell application "Microsoft PowerPoint"
        open POSIX file inputPath
        set deck to active presentation
        save deck in outputFile as save as PDF
        close deck saving no
    end tell
end run
