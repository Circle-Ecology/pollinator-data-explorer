# Embedding the explorer in Squarespace

Paste this into a **Code** block (HTML mode) in place of the current embed.
Replace `YOUR-SITE.netlify.app` with the explorer's address.

```html
<iframe
  id="pollinator-explorer"
  src="https://YOUR-SITE.netlify.app/embed"
  title="Pollinator Data Explorer"
  style="display: block; width: 100%; height: 2400px; border: 0;"
></iframe>
<script>
  (function () {
    var frame = document.getElementById('pollinator-explorer')
    var origin = new URL(frame.src).origin

    window.addEventListener('message', function (event) {
      if (event.origin !== origin || event.source !== frame.contentWindow) return
      var data = event.data
      if (!data || data.type !== 'pollinator-explorer:height') return
      frame.style.height = data.height + 'px'
    })
  })()
</script>
```

The explorer sends its height whenever it changes (loading, switching tabs,
opening a site), and the script resizes the frame to match, so visitors only
scroll the Squarespace page.

## Notes

- **Plan:** Squarespace only runs JavaScript in a Code block on some paid plans
  (not Basic). Without the script the frame stays at the `height` above.
- **Preview:** the Squarespace editor may not run the script. Check the saved,
  published page while logged out or in a private window.
- **Fixed-height block:** if the code sits in a grid section, make sure the
  block is not set to a fixed or "stretch" height, and remove any wrapper with
  its own height or `overflow` setting.
