"use client"

import { Highlight } from "@tiptap/extension-highlight"
import { TaskList } from "@tiptap/extension-list"
import Placeholder from "@tiptap/extension-placeholder"
import { Subscript } from "@tiptap/extension-subscript"
import { Superscript } from "@tiptap/extension-superscript"
import { TextAlign } from "@tiptap/extension-text-align"
import { Typography } from "@tiptap/extension-typography"
import { Selection } from "@tiptap/extensions"
import { DOMSerializer } from "@tiptap/pm/model"
import {
  type Editor,
  EditorContent,
  EditorContext,
  useEditor,
} from "@tiptap/react"
import { StarterKit } from "@tiptap/starter-kit"
import { useImperativeHandle } from "react"

import { handleImageUpload, MAX_FILE_SIZE } from "@/lib/tiptap-utils"
import { cn } from "@/lib/utils"
import { BlockquoteButton } from "./blockquote-button"
import { ChangesToolbar } from "./change-tracking"
import { applyTrackedChanges, type ChangeItem } from "./change-tracking/helpers"
import { CodeBlockButton } from "./code-block-button"
import { ColorHighlightPopover } from "./color-highlight"
import { ExportButton } from "./export-button"
import {
  AcceptedItemNode,
  ChangeIndicatorNode,
  InlineChangeMark,
  RejectedItemNode,
} from "./extensions/change-indicator"
import { editorStyles } from "./extensions/editor-style"
import { CustomHeading } from "./extensions/heading-node"
import { HorizontalRule } from "./extensions/horizontal-rule-node"
import { CustomImageNode } from "./extensions/image"
import {
  ImageUploadNode,
  type ImageUploadNodeOptions,
} from "./extensions/image-upload"
import { CustomTaskItem } from "./extensions/task-item"
import testContent from "./extensions/test.json"
import { HeadingDropdownMenu } from "./heading-dropdown-menu"
import { ImageUploadButton } from "./image-upload-button"
import { LinkPopover } from "./link-popover"
import { ListDropdownMenu } from "./list-dropdown-menu"
import { MarkButton } from "./mark-button"
import { TextAlignButton } from "./text-align-button"
import { Toolbar, ToolbarSeparator, ToolbarToggleGroup } from "./toolbar"
import { UndoRedoButton } from "./undo-redo-button"

const EditorToolbar = ({ className }: { className?: string }) => {
  return (
    <Toolbar
      className={cn(
        "flex h-12 items-center overflow-x-auto border-0 border-b border-input md:justify-center",
        className
      )}
    >
      <ToolbarToggleGroup type="single">
        <UndoRedoButton action="undo" />
        <UndoRedoButton action="redo" />
      </ToolbarToggleGroup>

      <ToolbarSeparator />

      <ToolbarToggleGroup type="multiple">
        <HeadingDropdownMenu levels={[1, 2, 3, 4]} />
        <ListDropdownMenu types={["bulletList", "orderedList", "taskList"]} />
        <BlockquoteButton />
        <CodeBlockButton />
      </ToolbarToggleGroup>

      <ToolbarSeparator />

      <ToolbarToggleGroup type="multiple">
        <MarkButton type="bold" />
        <MarkButton type="italic" />
        <MarkButton type="strike" />
        <MarkButton type="code" />
        <MarkButton type="underline" />
        <ColorHighlightPopover />
        <LinkPopover />
      </ToolbarToggleGroup>

      <ToolbarSeparator />

      <ToolbarToggleGroup type="multiple">
        <MarkButton type="superscript" />
        <MarkButton type="subscript" />
      </ToolbarToggleGroup>

      <ToolbarSeparator />

      <ToolbarToggleGroup type="single">
        <TextAlignButton align="left" />
        <TextAlignButton align="center" />
        <TextAlignButton align="right" />
        <TextAlignButton align="justify" />
      </ToolbarToggleGroup>

      <ToolbarSeparator />

      <ToolbarToggleGroup type="multiple">
        <ImageUploadButton text="Add" />
      </ToolbarToggleGroup>

      <ToolbarSeparator />

      <ToolbarToggleGroup type="multiple">
        <ExportButton />
      </ToolbarToggleGroup>
    </Toolbar>
  )
}

export type ProofreadScope = "selection" | "document"

export type EditorSelectionSnapshot = {
  from: number
  to: number
  html: string
  text: string
  isEmpty: boolean
}

export type SimpleEditorRef = {
  focus: () => void
  blur: () => void
  setContent: (content: string) => void
  getHTML: () => string
  getSelection: () => EditorSelectionSnapshot
  applyProofread: (payload: {
    scope: ProofreadScope
    html: string
    range?: { from: number; to: number }
    changes?: ChangeItem[]
  }) => boolean
}

function getSelectionSnapshot(editor: Editor | null): EditorSelectionSnapshot {
  if (!editor) {
    return {
      from: 0,
      to: 0,
      html: "",
      text: "",
      isEmpty: true,
    }
  }

  const { from, to, empty } = editor.state.selection

  if (empty) {
    return {
      from,
      to,
      html: "",
      text: "",
      isEmpty: true,
    }
  }

  const container = document.createElement("div")
  const serializer = DOMSerializer.fromSchema(editor.schema)
  const fragment = editor.state.doc.slice(from, to).content

  container.appendChild(serializer.serializeFragment(fragment))

  return {
    from,
    to,
    html: container.innerHTML,
    text: editor.state.doc.textBetween(from, to, "\n\n"),
    isEmpty: false,
  }
}

export function SimpleEditor({
  className,
  editorContentClassName,
  toolbarClassName,
  editorWrapperClassName,
  onChange,
  onSelectionChange,
  value,
  ref,
  error,
  imageUploadModes = ["url", "upload"],
  placeholder = "Start typing here...",
}: {
  className?: string
  editorContentClassName?: string
  toolbarClassName?: string
  editorWrapperClassName?: string
  onChange?: (content: string) => void
  onSelectionChange?: (selection: EditorSelectionSnapshot) => void
  value?: string
  error?: boolean
  ref?: React.Ref<SimpleEditorRef>
  imageUploadModes?: ImageUploadNodeOptions["modes"]
  placeholder?: string
}) {
  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        autocomplete: "off",
        autocorrect: "off",
        autocapitalize: "off",
        "aria-label": "Main content area, start typing to enter text.",
        class: "focus:outline-none",
      },
    },
    extensions: [
      StarterKit.configure({
        heading: false,
        link: {
          openOnClick: false,
          enableClickSelection: true,
          HTMLAttributes: { class: editorStyles.link },
        },
        paragraph: {
          HTMLAttributes: { class: editorStyles.paragraph },
        },
        blockquote: {
          HTMLAttributes: { class: editorStyles.blockquote },
        },
        code: {
          HTMLAttributes: { class: editorStyles.code },
        },
        codeBlock: {
          HTMLAttributes: { class: editorStyles.codeBlock },
        },
        orderedList: {
          HTMLAttributes: { class: editorStyles.list.ordered },
        },
        bulletList: {
          HTMLAttributes: { class: editorStyles.list.bullet },
        },
        horizontalRule: HorizontalRule,
      }),
      Placeholder.configure({
        placeholder,
      }),
      CustomHeading.configure({
        levels: [1, 2, 3, 4, 5, 6],
      }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      TaskList.configure({
        HTMLAttributes: { class: editorStyles.taskList.list },
      }),
      CustomTaskItem.configure({
        nested: true,
        HTMLAttributes: { class: editorStyles.taskList.item },
      }),
      Highlight.configure({ multicolor: true }),
      CustomImageNode,
      Typography,
      Superscript,
      Subscript,
      Selection,
      ImageUploadNode.configure({
        accept: "image/*",
        maxSize: MAX_FILE_SIZE,
        limit: 3,
        upload: handleImageUpload,
        onError: (error) => console.error("Upload failed:", error),
        modes: imageUploadModes,
      }),
      ChangeIndicatorNode.configure({
        onChangeAccepted: () => {
          // handle change accepted
        },
        onChangeRejected: () => {
          // handle change rejected
        },
      }),
      AcceptedItemNode,
      RejectedItemNode,
      InlineChangeMark,
    ],
    content: value || testContent,
    onCreate: ({ editor }) => {
      onChange?.(editor.isEmpty ? "" : editor.getHTML())
      onSelectionChange?.(getSelectionSnapshot(editor))
    },
    onUpdate: ({ editor }) => {
      onChange?.(editor.isEmpty ? "" : editor.getHTML())
    },
    onSelectionUpdate: ({ editor }) => {
      onSelectionChange?.(getSelectionSnapshot(editor))
    },
  })

  useImperativeHandle(ref, () => ({
    // Mimic the focus and blur methods from react-hook-form.
    focus: () => editor?.commands.focus(),
    blur: () => editor?.commands.blur(),
    setContent: (content: string) => {
      editor?.commands.setContent(content)
    },
    getHTML: () => editor?.getHTML() ?? "",
    getSelection: () => getSelectionSnapshot(editor),
    applyProofread: ({ scope, html, range, changes }) => {
      if (!editor) return false

      // Prefer tracked changes when available — applies inlineChange marks
      // so the user can review each suggestion before committing.
      if (changes && changes.length > 0) {
        const scopeRange =
          scope === "selection" && range
            ? { from: range.from, to: range.to }
            : undefined
        return applyTrackedChanges(editor, changes, scopeRange)
      }

      // Fallback: direct HTML replacement (no change tracking)
      if (!html.trim()) return false

      if (scope === "document") {
        return editor.commands.setContent(html)
      }

      const from = range?.from ?? editor.state.selection.from
      const to = range?.to ?? editor.state.selection.to

      if (from === to) return false

      return editor.chain().focus().insertContentAt({ from, to }, html).run()
    },
  }))

  return (
    <div
      className={cn(
        "group/input-group relative flex w-full flex-col-reverse rounded-md border border-input shadow-xs transition-[color,box-shadow] outline-none md:flex-col dark:bg-input/30",
        "h-[60lvh] min-w-0 overflow-y-auto",

        // Focus state.
        "has-[.ProseMirror-focused]:border-ring has-[.ProseMirror-focused]:ring-[3px] has-[.ProseMirror-focused]:ring-ring/50",
        // Error state.
        "has-[[data-slot][aria-invalid=true]]:border-destructive has-[[data-slot][aria-invalid=true]]:ring-destructive/20 dark:has-[[data-slot][aria-invalid=true]]:ring-destructive/40",
        className
      )}
    >
      <EditorContext.Provider value={{ editor }}>
        <EditorToolbar className={toolbarClassName} />
        <div className={cn("flex-1 overflow-y-auto", editorWrapperClassName)}>
          <EditorContent
            aria-invalid={error}
            className={cn(
              "h-full p-4 pb-40 [&>div]:h-full",
              editorContentClassName
            )}
            data-slot="main-editor"
            editor={editor}
            role="presentation"
          />
        </div>

        {editor && <ChangesToolbar editor={editor} />}
      </EditorContext.Provider>
    </div>
  )
}
