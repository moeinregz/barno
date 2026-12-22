import { fixItem } from "../utils/items";

export function GoodsName({item,category,quantity=false}) {
  const good=fixItem({...item,title:item?.title || item?.name});
  return <span className="break-words">
    <bdi>{good.title}</bdi>
    {category && <span className="ms-1 inline-block max-w-full whitespace-normal rounded-md border border-teal/25 bg-teal-soft px-1.5 text-[11px] font-semibold leading-5 text-teal print:border-black print:bg-white print:text-black">{category}</span>}
    {quantity && good.quantity ? <bdi> ×{good.quantity}</bdi> : null}
  </span>;
}

export function GoodsList({parcel,quantity}) {
  const items=parcel.items?.length ? parcel.items : [{title:parcel.content,quantity:parcel.goodsQuantity}];
  return items.map((item,i)=><span key={i}>{i>0 && "، "}<GoodsName item={item} category={parcel.goodsCategories?.[i]} quantity={quantity}/></span>);
}

export function PrintGoods({parcel,index}) {
  const items=parcel.items?.length ? parcel.items : [{title:parcel.content}];
  const names=new Set();
  items.forEach((item,i)=>{
    if (index!=null && index!==i) return;
    const category=parcel.goodsCategories?.[i];
    const {title}=fixItem({...item,title:item?.title || item?.name});
    if (title!=="—" || category) names.add(category ? category+" · "+title : title);
  });
  if (!names.size) return null;
  return <div dir="rtl" className="min-w-0 text-right text-xs font-extrabold leading-5 text-navy print:text-black [overflow-wrap:anywhere]">
    {[...names].map(name=><div key={name}>{name}</div>)}
  </div>;
}
