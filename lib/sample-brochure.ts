import type { SampleEntry } from '@/lib/types'

function escapeHtml(value: unknown) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

function getSampleStatus(sample: SampleEntry) {
  return String(sample.sample_status || sample.status || '샘플입고')
}

function naturalCompare(a: string, b: string) {
  return a.localeCompare(b, undefined, {
    numeric: true,
    sensitivity: 'base',
  })
}

function getDisplayCode(items: SampleEntry[], chinaCode: string) {
  const koreaCode = items.find((item) => item.korea_code?.trim())?.korea_code?.trim()
  return koreaCode || chinaCode || '품번없음'
}

function getColorLabel(sample: SampleEntry) {
  const name = sample.color_name?.trim() || ''
  const code = sample.color_code?.trim() || ''

  if (name && code) return `${name} (${code})`
  return name || code || '-'
}

function chunk<T>(items: T[], size: number) {
  const result: T[][] = []

  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size))
  }

  return result
}

export function downloadSampleBrochureHtml(
  date: string,
  chinaMap: Map<string, SampleEntry[]>
) {
  const models = Array.from(chinaMap.entries())
    .map(([chinaCode, items]) => {
      const sortedItems = [...items].sort((a, b) => {
        const colorCodeCompare = naturalCompare(
          a.color_code || '',
          b.color_code || ''
        )

        if (colorCodeCompare !== 0) return colorCodeCompare

        return naturalCompare(a.color_name || '', b.color_name || '')
      })

      return {
        chinaCode,
        displayCode: getDisplayCode(sortedItems, chinaCode),
        items: sortedItems,
      }
    })
    .sort((a, b) => naturalCompare(a.displayCode, b.displayCode))

  const pages = models.flatMap((model) => {
    const itemChunks = chunk(model.items, 8)

    return itemChunks.map((items, index) => ({
      ...model,
      items,
      chunkIndex: index + 1,
      chunkTotal: itemChunks.length,
    }))
  })

  const totalPages = pages.length

  const modelNav = pages
    .map((page, index) => {
      const continuation =
        page.chunkTotal > 1
          ? ` (${page.chunkIndex}/${page.chunkTotal})`
          : ''

      return `<a class="nav-btn" href="#page-${index + 1}">${escapeHtml(
        page.displayCode
      )}${continuation}</a>`
    })
    .join('')

  const sections = pages
    .map((page, pageIndex) => {
      const continuation =
        page.chunkTotal > 1
          ? ` <span class="continuation">(${page.chunkIndex}/${page.chunkTotal})</span>`
          : ''

      const cards = page.items
        .map((sample) => {
          const imageUrl = sample.image_url || ''
          const colorLabel = getColorLabel(sample)
          const note = sample.note || sample.memo || ''
          const status = getSampleStatus(sample)

          const image = imageUrl
            ? `<img class="zoomable-image" src="${escapeHtml(
                imageUrl
              )}" alt="${escapeHtml(
                `${page.displayCode} ${colorLabel}`
              )}" loading="eager" decoding="async" title="클릭해서 원본 이미지 보기">`
            : '<div class="image-placeholder">이미지 준비중</div>'

          return `
            <article class="sample-card">
              <div class="image-wrap">${image}</div>
              <div class="card-meta">
                <div class="meta-line">
                  <span class="label">색상</span>
                  <span class="value">${escapeHtml(colorLabel)}</span>
                </div>
                ${
                  note
                    ? `<div class="meta-line note">
                        <span class="label">비고</span>
                        <span class="value">${escapeHtml(note)}</span>
                      </div>`
                    : ''
                }
                <div class="meta-line status-line">
                  <span class="label">진행여부</span>
                  <span class="value">${escapeHtml(status)}</span>
                </div>
              </div>
            </article>
          `
        })
        .join('')

      const searchText = [
        page.displayCode,
        page.chinaCode,
        ...page.items.flatMap((sample) => [
          sample.korea_code || '',
          sample.color_code || '',
          sample.color_name || '',
          sample.note || sample.memo || '',
          getSampleStatus(sample),
        ]),
      ]
        .join(' ')
        .toLowerCase()

      return `
        <section
          class="model-page"
          id="page-${pageIndex + 1}"
          data-search="${escapeHtml(searchText)}"
        >
          <header class="model-header">
            <h2>${escapeHtml(page.displayCode)}${continuation}</h2>
            <div class="model-meta">
              <span class="meta-title">중국품번</span>
              <strong>${escapeHtml(page.chinaCode)}</strong>
            </div>
          </header>

          <div class="sample-grid">${cards}</div>
          <div class="print-page-number">${pageIndex + 1} / ${totalPages}</div>
        </section>
      `
    })
    .join('')

  const html = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>샘플 브로슈어 ${escapeHtml(date)}</title>
<style>
:root{
  --bg:#f5f7fb;
  --surface:#fff;
  --text:#171a21;
  --muted:#667085;
  --line:#d8e0e8;
  --brand:#203c68;
  --shadow:0 12px 28px rgba(16,24,40,.07)
}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{
  margin:0;
  font-family:"Pretendard","Noto Sans KR",Arial,sans-serif;
  background:var(--bg);
  color:var(--text)
}
a{text-decoration:none;color:inherit}
.app{max-width:1600px;margin:auto;padding:24px 24px 80px}
.hero{
  padding:28px 30px;
  background:linear-gradient(135deg,#203c68,#31578c);
  color:#fff;
  border-radius:24px;
  box-shadow:var(--shadow)
}
.hero h1{margin:0 0 8px;font-size:30px}
.hero p{margin:0;color:rgba(255,255,255,.88)}
.chips{display:flex;gap:9px;flex-wrap:wrap;margin-top:16px}
.chip{
  padding:7px 11px;
  border-radius:999px;
  background:rgba(255,255,255,.13);
  border:1px solid rgba(255,255,255,.18);
  font-size:12px
}
.toolbar{
  position:sticky;
  top:0;
  z-index:20;
  background:rgba(245,247,251,.93);
  backdrop-filter:blur(10px);
  display:flex;
  gap:12px;
  padding:14px 0
}
.search{
  flex:1;
  background:#fff;
  border:1px solid var(--line);
  border-radius:14px;
  box-shadow:var(--shadow);
  padding:0 14px
}
.search input{
  width:100%;
  border:0;
  outline:0;
  padding:13px 0;
  background:transparent;
  font-size:14px
}
.btn{
  border:1px solid var(--line);
  background:#fff;
  border-radius:14px;
  padding:12px 16px;
  cursor:pointer;
  box-shadow:var(--shadow);
  font-weight:700
}
.model-nav{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0 24px}
.nav-btn{
  border:1px solid var(--line);
  background:#fff;
  border-radius:11px;
  padding:8px 11px;
  font-size:12px;
  font-weight:700;
  color:#475467
}
.model-page{
  position:relative;
  background:#fff;
  border:1px solid var(--line);
  border-radius:22px;
  box-shadow:var(--shadow);
  padding:24px;
  margin-bottom:22px
}
.model-header{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:16px;
  margin-bottom:16px
}
.model-header h2{margin:0;font-size:24px}
.continuation{font-size:13px;color:var(--muted);font-weight:600}
.model-meta{display:flex;align-items:center;gap:8px}
.meta-title{font-size:12px;color:var(--muted)}
.model-meta strong{font-size:15px}
.sample-grid{
  display:grid;
  grid-template-columns:repeat(4,minmax(0,1fr));
  gap:14px
}
.sample-card{
  border:1px solid var(--line);
  border-radius:18px;
  overflow:hidden;
  background:#fff
}
.image-wrap{
  height:310px;
  background:#f2f4f7;
  display:flex;
  align-items:center;
  justify-content:center
}
.image-wrap img{
  width:100%;
  height:100%;
  object-fit:contain;
  background:#fff
}
.image-placeholder{color:var(--muted);font-size:13px}
.card-meta{padding:12px 13px;display:grid;gap:7px}
.meta-line{
  display:flex;
  justify-content:space-between;
  gap:12px;
  font-size:13px
}
.meta-line .label{color:var(--muted);white-space:nowrap}
.meta-line .value{text-align:right;font-weight:700}
.meta-line.note{
  padding-top:7px;
  border-top:1px solid #eef1f5
}
.meta-line.note .value{font-weight:500}
.status-line .value{color:#344054}
.print-page-number{display:none}
.hidden{display:none!important}
.zoomable-image{cursor:zoom-in;transition:opacity .15s ease}
.zoomable-image:hover{opacity:.92}
.image-lightbox{
  display:none;
  position:fixed;
  inset:0;
  z-index:99999;
  background:rgba(0,0,0,.86);
  align-items:center;
  justify-content:center;
  padding:28px
}
.image-lightbox.open{display:flex}
.image-lightbox-content{
  position:relative;
  display:flex;
  align-items:center;
  justify-content:center;
  width:100%;
  height:100%
}
.image-lightbox img{
  display:block;
  max-width:95vw;
  max-height:92vh;
  width:auto;
  height:auto;
  object-fit:contain;
  background:#fff;
  box-shadow:0 20px 60px rgba(0,0,0,.45)
}
.image-lightbox-close{
  position:fixed;
  top:18px;
  right:22px;
  z-index:100000;
  width:44px;
  height:44px;
  border:0;
  border-radius:50%;
  background:rgba(255,255,255,.95);
  color:#111827;
  font-size:30px;
  line-height:1;
  cursor:pointer;
  display:flex;
  align-items:center;
  justify-content:center;
  box-shadow:0 8px 24px rgba(0,0,0,.25)
}
.image-lightbox-caption{
  position:fixed;
  left:50%;
  bottom:18px;
  transform:translateX(-50%);
  max-width:80vw;
  padding:8px 14px;
  border-radius:999px;
  background:rgba(0,0,0,.62);
  color:#fff;
  font-size:13px;
  text-align:center
}
body.lightbox-open{overflow:hidden}
@media(max-width:900px){
  .sample-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .model-header{align-items:flex-start;flex-direction:column}
}
@page{size:A4 landscape;margin:0}
@media print{
  html,body{
    margin:0!important;
    padding:0!important;
    background:#fff!important;
    -webkit-print-color-adjust:exact;
    print-color-adjust:exact
  }
  .hero,.toolbar,.model-nav,.image-lightbox{display:none!important}
  .app{max-width:none!important;margin:0!important;padding:0!important}
  .model-page{
    width:297mm!important;
    height:210mm!important;
    margin:0!important;
    padding:8mm 9mm!important;
    border:0!important;
    border-radius:0!important;
    box-shadow:none!important;
    overflow:hidden!important;
    break-after:page!important;
    page-break-after:always!important;
    display:flex!important;
    flex-direction:column!important
  }
  .model-page:last-of-type{
    break-after:auto!important;
    page-break-after:auto!important
  }
  .model-header{
    display:flex!important;
    flex-direction:row!important;
    align-items:center!important;
    justify-content:space-between!important;
    margin:0 0 4mm!important;
    min-height:11mm!important
  }
  .model-header h2{
    font-size:18pt!important;
    line-height:1.1!important;
    margin:0!important
  }
  .sample-grid{
    flex:1 1 auto!important;
    min-height:0!important;
    display:grid!important;
    grid-template-columns:repeat(4,minmax(0,1fr))!important;
    gap:3.5mm!important;
    align-content:start!important
  }
  .sample-card{
    min-width:0!important;
    min-height:0!important;
    border:.35mm solid #dbe2ea!important;
    border-radius:3mm!important;
    overflow:hidden!important;
    break-inside:avoid!important
  }
  .image-wrap{height:105mm!important}
  .sample-grid:has(.sample-card:nth-child(5)) .image-wrap{height:62mm!important}
  .image-wrap img{
    width:100%!important;
    height:100%!important;
    object-fit:contain!important
  }
  .card-meta{padding:2.2mm 2.5mm 2.5mm!important;gap:.8mm!important}
  .meta-line{font-size:8.5pt!important;line-height:1.25!important}
  .meta-line.note{
    display:flex!important;
    margin-top:.8mm!important;
    padding-top:.8mm!important;
    font-size:7.5pt!important;
    line-height:1.2!important
  }
  .print-page-number{
    display:block!important;
    position:absolute!important;
    right:8mm!important;
    bottom:5mm!important;
    font-size:8pt!important;
    color:#475467!important;
    font-weight:600!important
  }
}
</style>
</head>
<body>
<div class="app">
  <header class="hero">
    <h1>샘플 브로슈어</h1>
    <p>${escapeHtml(date)} 기준 샘플 리스트</p>
    <div class="chips">
      <span class="chip">모델 ${models.length}개</span>
      <span class="chip">이미지 ${models.reduce(
        (sum, model) => sum + model.items.length,
        0
      )}개</span>
      <span class="chip">A4 가로 · 모델별 최대 8개</span>
    </div>
  </header>

  <div class="toolbar">
    <label class="search">
      <input id="searchInput" placeholder="품번, 색상, 비고, 진행여부 검색">
    </label>
    <button id="printBtn" class="btn" type="button">인쇄 / PDF 저장</button>
  </div>

  <nav class="model-nav">${modelNav}</nav>
  <main>${sections}</main>
</div>

<div id="imageLightbox" class="image-lightbox" aria-hidden="true">
  <button
    id="imageLightboxClose"
    class="image-lightbox-close"
    type="button"
    aria-label="닫기"
  >×</button>
  <div class="image-lightbox-content">
    <img id="imageLightboxImg" src="" alt="">
  </div>
  <div id="imageLightboxCaption" class="image-lightbox-caption"></div>
</div>

<script>
document.addEventListener('DOMContentLoaded', () => {
  const input = document.getElementById('searchInput')
  const pages = [...document.querySelectorAll('.model-page')]
  const navButtons = [...document.querySelectorAll('.nav-btn')]
  const printBtn = document.getElementById('printBtn')
  const lightbox = document.getElementById('imageLightbox')
  const lightboxImg = document.getElementById('imageLightboxImg')
  const caption = document.getElementById('imageLightboxCaption')
  const closeBtn = document.getElementById('imageLightboxClose')

  const updatePageNumbers = () => {
    const visiblePages = pages.filter(
      (page) => !page.classList.contains('hidden')
    )

    visiblePages.forEach((page, index) => {
      const pageNumber = page.querySelector('.print-page-number')
      if (pageNumber) {
        pageNumber.textContent = \`\${index + 1} / \${visiblePages.length}\`
      }
    })
  }

  const applySearch = () => {
    const keyword = (input?.value || '').trim().toLowerCase()

    pages.forEach((page) => {
      const visible =
        !keyword || (page.dataset.search || '').includes(keyword)

      page.classList.toggle('hidden', !visible)
    })

    navButtons.forEach((button) => {
      const target = document.querySelector(button.getAttribute('href'))
      button.classList.toggle(
        'hidden',
        !target || target.classList.contains('hidden')
      )
    })

    updatePageNumbers()
  }

  const preloadVisibleImages = () =>
    Promise.all(
      [...document.querySelectorAll('.model-page:not(.hidden) img')].map(
        (image) => {
          image.loading = 'eager'

          if (image.complete) return Promise.resolve()

          return new Promise((resolve) => {
            image.onload = resolve
            image.onerror = resolve
          })
        }
      )
    )

  const openLightbox = (image) => {
    lightboxImg.src = image.currentSrc || image.src
    lightboxImg.alt = image.alt || ''
    caption.textContent = image.alt || ''
    lightbox.classList.add('open')
    lightbox.setAttribute('aria-hidden', 'false')
    document.body.classList.add('lightbox-open')
  }

  const closeLightbox = () => {
    lightbox.classList.remove('open')
    lightbox.setAttribute('aria-hidden', 'true')
    document.body.classList.remove('lightbox-open')
    lightboxImg.src = ''
  }

  document.querySelectorAll('.zoomable-image').forEach((image) => {
    image.addEventListener('click', () => openLightbox(image))
  })

  closeBtn?.addEventListener('click', closeLightbox)

  lightbox?.addEventListener('click', (event) => {
    if (
      event.target === lightbox ||
      event.target.classList.contains('image-lightbox-content')
    ) {
      closeLightbox()
    }
  })

  document.addEventListener('keydown', (event) => {
    if (
      event.key === 'Escape' &&
      lightbox?.classList.contains('open')
    ) {
      closeLightbox()
    }
  })

  input?.addEventListener('input', applySearch)

  printBtn?.addEventListener('click', async () => {
    const oldText = printBtn.textContent

    printBtn.disabled = true
    printBtn.textContent = '이미지 불러오는 중...'

    applySearch()
    await preloadVisibleImages()
    await new Promise((resolve) => setTimeout(resolve, 250))

    printBtn.textContent = oldText
    printBtn.disabled = false

    window.print()
  })

  applySearch()
  preloadVisibleImages()
})
</script>
</body>
</html>`

  const blob = new Blob([html], {
    type: 'text/html;charset=utf-8',
  })

  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')

  anchor.href = url
  anchor.download = `샘플리스트_${date}_브로슈어.html`

  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()

  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
