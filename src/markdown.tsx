import { marked } from "marked";
import DOMPurify from "dompurify";
export function Markdown({ text }: { text: string }) {
  return (
    <div
      class="prose"
      dangerouslySetInnerHTML={{
        __html: DOMPurify.sanitize(
          marked.parse(text, { async: false, breaks: true }),
          {
            ALLOWED_TAGS: [
              "p",
              "br",
              "strong",
              "em",
              "ul",
              "ol",
              "li",
              "pre",
              "code",
              "blockquote",
              "h1",
              "h2",
              "h3",
              "h4",
              "del",
              "hr",
              "table",
              "thead",
              "tbody",
              "tr",
              "td",
              "th",
            ],
            ALLOWED_ATTR: [],
          },
        ),
      }}
    />
  );
}
