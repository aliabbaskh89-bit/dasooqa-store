// بيانات وأدوات مشتركة بين المتجر ولوحة التحكم
const STOCK_LABEL = { in: 'متوفر', low: 'كمية محدودة', out: 'نفد' };
const LOW_STOCK = 3;
const KEY = 'dasooqa-demo-v1';
const fmt = n => Number(n).toLocaleString('en-US') + ' د.ع';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = id => document.getElementById(id);
const stockOf = q => q <= 0 ? 'out' : q <= LOW_STOCK ? 'low' : 'in';
const stOf = p => p.stock || stockOf(p.quantity);
const now = Date.now();
// بدّل الرقم والحساب هنا بمعلومات DASOOQA الحقيقية
const SHOP = { whatsapp: '9647719754442', instagram: 'https://www.instagram.com/dasooqa_5' };
const priceText = p => p.price > 0 ? fmt(p.price) : 'اسأل عن السعر';
const waLink = text => `https://wa.me/${SHOP.whatsapp}?text=${encodeURIComponent(text)}`;
const ART = { 'كيبوردات': 'img/kb.svg', 'ماوسات': 'img/ms.svg', 'سماعات': 'img/hs.svg', 'اكسسوارات': 'img/stand.svg' };
const SAMPLE = [
  ['ماوس Attack Shark لاسلكي - أسود', 0, 5, 'ماوسات', 'وياه قاعدة شحن بإضاءة RGB ومستقبل USB', 'img/p/shark-black.jpg'],
  ['ماوس Attack Shark لاسلكي - أبيض', 0, 5, 'ماوسات', 'وياه قاعدة شحن بإضاءة RGB ومستقبل USB', 'img/p/shark-white.jpg'],
  ['ماوس جيمنج لاسلكي XX - أسود', 0, 5, 'ماوسات', 'لاسلكي وياه مستقبل USB، تصميم بنقشة مميزة', 'img/p/mouse-black.jpg'],
  ['ماوس جيمنج لاسلكي XX - أبيض', 0, 5, 'ماوسات', 'لاسلكي وياه مستقبل USB، تصميم بنقشة مميزة', 'img/p/mouse-white.jpg'],
  ['كيبورد 60% RGB', 0, 5, 'كيبوردات', 'حجم صغير، إضاءة RGB، كيبل Type-C', 'img/p/kb-60.jpg'],
  ['كيبورد جيمنج RGB حجم كامل', 0, 5, 'كيبوردات', 'إضاءة ملونة وأزرار وسائط', 'img/p/kb-full.jpg'],
  ['إضاءة شاشة معلّقة RGB', 0, 5, 'إضاءة', 'تتعلق فوك الشاشة، إضاءة بيضة للقراءة وألوان RGB', 'img/p/light-bar.jpg'],
  ['شريط إضاءة LED ذكي (بلوتوث)', 0, 5, 'إضاءة', 'ألوان RGB، يتحكم بيه من الموبايل أو الريموت', 'img/p/led-strip.jpg'],
  ['إضاءة خلفية للشاشة RGB', 0, 5, 'إضاءة', 'تنحط ورا الشاشة وتتزامن ويا ألوانها', 'img/p/monitor-light.jpg'],
  ['ستاند سماعتين RGB', 0, 5, 'اكسسوارات', 'يشيل سماعتين، بإضاءة ملونة', 'img/p/stand-2.jpg'],
  ['ستاند سماعة RGB', 0, 5, 'اكسسوارات', 'إضاءة ملونة وريموت بالكيبل', 'img/p/stand-1.jpg'],
  ['ساعة رقمية LED - أسود', 0, 5, 'ساعات', 'ساعة ثلاثية الأبعاد بإضاءة LED، بيها منبه وتقيس حرارة الغرفة', 'img/p/clock-black.jpg'],
  ['ساعة رقمية LED - أبيض', 0, 5, 'ساعات', 'ساعة ثلاثية الأبعاد بإضاءة LED، بيها منبه وتقيس حرارة الغرفة', 'img/p/clock-white.jpg'],
  ['كفر يد PS5 قطة - أبيض', 0, 5, 'اكسسوارات بلايستيشن', 'سيليكون، وياه غطاءين للأنالوك', 'img/p/ps5-white.jpg'],
  ['كفر يد PS5 قطة - أسود', 0, 5, 'اكسسوارات بلايستيشن', 'سيليكون، وياه غطاءين للأنالوك', 'img/p/ps5-black.jpg'],
  ['كفر يد PS5 قطة - أزرق', 0, 5, 'اكسسوارات بلايستيشن', 'سيليكون، وياه غطاءين للأنالوك', 'img/p/ps5-blue.jpg'],
  ['كفر يد PS5 قطة - بنفسجي', 0, 5, 'اكسسوارات بلايستيشن', 'سيليكون، وياه غطاءين للأنالوك', 'img/p/ps5-purple.jpg'],
  ['كفر يد PS5 قطة - وردي', 0, 5, 'اكسسوارات بلايستيشن', 'سيليكون، وياه غطاءين للأنالوك', 'img/p/ps5-pink.jpg'],
  ['نبتة صناعية صغيرة', 0, 5, 'ديكور', 'للمكتب والرفوف، أشكال متعددة', 'img/p/plants.jpg'],
  ['ماوس باد طوبوغرافي أسود', 0, 5, 'ماوس باد', 'ماوس باد كبير يغطي الكيبورد والماوس، خياطة أطراف وضد المي', 'img/p/pad-topo-black.jpg'],
  ['ماوس باد طوبوغرافي أبيض', 0, 5, 'ماوس باد', 'ماوس باد كبير يغطي الكيبورد والماوس، خياطة أطراف وضد المي', 'img/p/pad-topo-white.jpg'],
  ['ماوس باد ماربل أسود وأبيض', 0, 5, 'ماوس باد', 'ماوس باد كبير يغطي الكيبورد والماوس، خياطة أطراف وضد المي', 'img/p/pad-swirl-bw.jpg'],
  ['ماوس باد ماربل رمادي', 0, 5, 'ماوس باد', 'ماوس باد كبير يغطي الكيبورد والماوس، خياطة أطراف وضد المي', 'img/p/pad-swirl-grey.jpg'],
  ['ماوس باد أمواج', 0, 5, 'ماوس باد', 'ماوس باد كبير يغطي الكيبورد والماوس، خياطة أطراف وضد المي', 'img/p/pad-waves.jpg'],
  ['ماوس باد تراثي', 0, 5, 'ماوس باد', 'ماوس باد كبير يغطي الكيبورد والماوس، خياطة أطراف وضد المي', 'img/p/pad-heritage.jpg'],
  ['ماوس باد غابة', 0, 5, 'ماوس باد', 'ماوس باد كبير يغطي الكيبورد والماوس، خياطة أطراف وضد المي', 'img/p/pad-forest.jpg'],
  ['ماوس باد خرسانة داكن', 0, 5, 'ماوس باد', 'ماوس باد كبير يغطي الكيبورد والماوس، خياطة أطراف وضد المي', 'img/p/pad-concrete-dark.jpg'],
  ['ماوس باد خرسانة رمادي', 0, 5, 'ماوس باد', 'ماوس باد كبير يغطي الكيبورد والماوس، خياطة أطراف وضد المي', 'img/p/pad-concrete-grey.jpg'],
  ['ماوس باد خرسانة فاتح', 0, 5, 'ماوس باد', 'ماوس باد كبير يغطي الكيبورد والماوس، خياطة أطراف وضد المي', 'img/p/pad-concrete-light.jpg'],
].map(([name, price, quantity, category, description, image], i) =>
  ({ id: 's' + i, name, price, quantity, category, description, image, createdAt: now - i * 1000 }));

let products = []; // تنملى من API بعد التحميل
const sorted = () => [...products].sort((a, b) => b.createdAt - a.createdAt);

function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 2200); }
function ask(text) {
  return new Promise(res => {
    $('modalText').textContent = text; $('modal').hidden = false;
    const done = v => { $('modal').hidden = true; res(v); };
    $('modalYes').onclick = () => done(true); $('modalNo').onclick = () => done(false);
  });
}
