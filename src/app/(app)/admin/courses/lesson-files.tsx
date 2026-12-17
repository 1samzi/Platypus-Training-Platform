"use client";
import { useState } from "react";
import { FileList, type ListedFile } from "@/components/files/file-list";
import { FileUploader } from "@/components/files/file-uploader";

export function LessonFilesPanel(props: { lessonId: string; files: ListedFile[]; editable: boolean }) {
  const [files, setFiles] = useState(props.files);
  return (
    <section aria-labelledby="lesson-files" className="space-y-4 border-t border-line pt-5">
      <div>
        <h3 id="lesson-files" className="text-xl font-black text-forest">Files</h3>
        <p className="text-sm text-muted">Learners see these under Materials. Only people assigned this course can open them.</p>
      </div>
      <FileList
        files={files}
        canRemove={props.editable}
        onRemoved={(id) => setFiles((f) => f.filter((x) => x.id !== id))}
        empty="No files yet."
      />
      {props.editable && (
        <FileUploader
          kind="lesson_material"
          targetId={props.lessonId}
          label="Add a file"
          hint="PDF up to 10 MB, or JPEG, PNG or WebP image up to 5 MB. Up to 20 files per lesson."
          withCaption
          onUploaded={(f) => setFiles((list) => [...list, { id: f.id, filename: f.filename, caption: f.caption, mime: f.mime, size: f.size }])}
        />
      )}
    </section>
  );
}
