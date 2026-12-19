// frontend/src/components/amazon/AmazonProductShelf.jsx
import { useRef } from 'react';
import { 
  ChevronLeft, 
  ChevronRight, 
  Star, 
  Server, 
  Database, 
  Zap, 
  Brain, 
  ShieldCheck, 
  HardDrive, 
  Cloud,
  CheckCircle2,
  Lock
} from 'lucide-react';

export default function AmazonProductShelf({
  title = 'Frequently Monitored Infrastructure & Failover Services',
  subtitle = 'Zero subscription dependencies • Pure pay-as-you-go cloud architecture',
  onNavigateTab,
  onTriggerMigration,
  isMigrating
}) {
  const shelfRef = useRef(null);

  const scroll = (direction) => {
    if (shelfRef.current) {
      const { scrollLeft, clientWidth } = shelfRef.current;
      const scrollAmount = clientWidth * 0.75;
      shelfRef.current.scrollTo({
        left: direction === 'left' ? scrollLeft - scrollAmount : scrollLeft + scrollAmount,
        behavior: 'smooth'
      });
    }
  };

  const products = [
    {
      id: 'ec2-instance',
      title: 'AWS EC2 c5.large Compute Instance (Mumbai ap-south-1)',
      asin: 'B0-EC2-C5L-MUM',
      badge: '#1 Best Seller in Compute',
      badgeType: 'bestseller',
      icon: Server,
      iconColor: 'text-amber-400',
      stars: 4.9,
      reviewsCount: '2,410',
      price: '$0.00',
      priceSub: 'Pay-as-you-go ($0.085/hr AWS native)',
      zeroSub: true,
      delivery: 'FREE Instant Telemetry Stream',
      inStock: true,
      actionText: 'Inspect Live Telemetry',
      actionTab: 'metrics'
    },
    {
      id: 'migration-pipeline',
      title: 'Autonomous 6-Stage Cross-Region Migration Pipeline',
      asin: 'B0-FAILOVER-SOP-6S',
      badge: "Amazon's Choice in Resilience",
      badgeType: 'choice',
      icon: Zap,
      iconColor: 'text-[#ff9900]',
      stars: 5.0,
      reviewsCount: '3,120',
      price: '$0.00',
      priceSub: 'Open Multi-Cloud Architecture',
      zeroSub: true,
      delivery: 'Instant Failover Execution (est. 45s)',
      inStock: true,
      actionText: '1-Click Failover',
      actionTab: 'migration',
      isPrimaryAction: true
    },
    {
      id: 'xgboost-engine',
      title: 'XGBoost Failure Prediction Engine v1.0.0 (80% Gate)',
      asin: 'B0-ML-XGB-PRED',
      badge: 'Top ML Model',
      badgeType: 'top',
      icon: Brain,
      iconColor: 'text-purple-400',
      stars: 4.85,
      reviewsCount: '920',
      price: '$0.00',
      priceSub: 'Embedded High-Frequency Inference',
      zeroSub: true,
      delivery: 'Continuous Sub-second Evaluation',
      inStock: true,
      actionText: 'View AI Risk Matrix',
      actionTab: 'predictions-alerts'
    },
    {
      id: 'aurora-db',
      title: 'Amazon Aurora PostgreSQL 15 Multi-AZ Read Replica',
      asin: 'B0-RDS-PG15-MAZ',
      badge: 'Zero Data Loss',
      badgeType: 'choice',
      icon: Database,
      iconColor: 'text-cyan-400',
      stars: 4.95,
      reviewsCount: '1,840',
      price: '$0.00',
      priceSub: 'No Licensing Premium',
      zeroSub: true,
      delivery: 'Active Standby (<5ms Lag Delta)',
      inStock: true,
      actionText: 'Verify DB Lag',
      actionTab: 'migration'
    },
    {
      id: 's3-replication',
      title: 'Amazon S3 Cross-Region Bucket Replication (CRRs)',
      asin: 'B0-S3-CRR-MUM-SIN',
      badge: '11 9s Durability',
      badgeType: 'bestseller',
      icon: HardDrive,
      iconColor: 'text-emerald-400',
      stars: 4.9,
      reviewsCount: '4,500',
      price: '$0.023',
      priceSub: 'Per GB stored (No subscriptions)',
      zeroSub: true,
      delivery: 'Sub-minute Cross-Region Sync',
      inStock: true,
      actionText: 'Inspect Storage',
      actionTab: 'future-scope'
    },
    {
      id: 'gcp-anthos',
      title: 'Google Cloud Anthos GKE Mesh (Phase 2 Multi-Cloud)',
      asin: 'B0-GCP-ANTHOS-P2',
      badge: 'Phase 2 Blueprint',
      badgeType: 'top',
      icon: Cloud,
      iconColor: 'text-blue-400',
      stars: 4.8,
      reviewsCount: '850',
      price: '$0.00',
      priceSub: 'Open Multi-Cloud Standard',
      zeroSub: true,
      delivery: 'Heterogeneous Container Steering',
      inStock: true,
      actionText: 'View Phase 2 Blueprint',
      actionTab: 'future-scope'
    }
  ];

  const renderStars = (rating) => {
    const fullStars = Math.floor(rating);
    return (
      <div className="flex items-center gap-0.5 text-[#ff9900]">
        {[...Array(5)].map((_, i) => (
          <Star 
            key={i} 
            size={13} 
            className={i < fullStars ? 'fill-[#ff9900] text-[#ff9900]' : 'text-slate-600'} 
          />
        ))}
      </div>
    );
  };

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 select-none relative group">
      
      {/* Shelf Header */}
      <div className="mb-4">
        <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
          {title}
        </h2>
        <p className="text-xs text-slate-400 font-medium">
          {subtitle}
        </p>
      </div>

      {/* Horizontal Carousel Viewport */}
      <div className="relative">
        
        {/* Scroll Left Button */}
        <button
          onClick={() => scroll('left')}
          className="absolute -left-3 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-[#232f3e]/90 hover:bg-[#37475a] text-white border border-[#3a4553] shadow-xl focus:outline-none transition-all hidden md:flex items-center justify-center opacity-0 group-hover:opacity-100"
          title="Scroll Left"
        >
          <ChevronLeft size={20} />
        </button>

        {/* Scroll Right Button */}
        <button
          onClick={() => scroll('right')}
          className="absolute -right-3 top-1/2 -translate-y-1/2 z-20 p-2.5 rounded-full bg-[#232f3e]/90 hover:bg-[#37475a] text-white border border-[#3a4553] shadow-xl focus:outline-none transition-all hidden md:flex items-center justify-center opacity-0 group-hover:opacity-100"
          title="Scroll Right"
        >
          <ChevronRight size={20} />
        </button>

        {/* Products Track */}
        <div 
          ref={shelfRef}
          className="flex items-stretch gap-4 overflow-x-auto pb-4 scrollbar-none snap-x"
        >
          {products.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.id}
                className="w-64 sm:w-72 shrink-0 bg-[#1a222f] border border-[#2d3b4e] hover:border-[#ff9900]/70 rounded-lg p-4 flex flex-col justify-between transition-all duration-200 snap-start relative group/item"
              >
                <div className="space-y-2.5">
                  
                  {/* Badge Header */}
                  <div className="flex items-center justify-between min-h-[22px]">
                    {item.badgeType === 'bestseller' && (
                      <span className="amazon-bestseller-badge">
                        {item.badge}
                      </span>
                    )}
                    {item.badgeType === 'choice' && (
                      <span className="amazon-choice-badge text-[10px]">
                        {item.badge}
                      </span>
                    )}
                    {item.badgeType === 'top' && (
                      <span className="bg-purple-600 text-white text-[10px] font-bold px-2 py-0.5 rounded shadow">
                        {item.badge}
                      </span>
                    )}
                    <span className="text-[10px] font-mono text-slate-500 ml-auto">
                      {item.asin}
                    </span>
                  </div>

                  {/* Icon Thumbnail (Amazon Product Image placeholder) */}
                  <div className="w-full h-24 rounded bg-[#131921] border border-[#2d3b4e] flex items-center justify-center p-3 relative overflow-hidden group-hover/item:border-[#ff9900]/40 transition-colors">
                    <div className="p-3 rounded-xl bg-[#232f3e] border border-[#3a4553] shadow-inner">
                      <Icon size={32} className={item.iconColor} />
                    </div>
                    {item.zeroSub && (
                      <span className="absolute bottom-1 right-1 text-[9px] font-mono font-bold px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                        Zero-Sub
                      </span>
                    )}
                  </div>

                  {/* Product Title */}
                  <h3 
                    onClick={() => onNavigateTab(item.actionTab)}
                    className="text-xs font-bold text-white hover:text-[#febd69] cursor-pointer line-clamp-2 leading-snug transition-colors"
                  >
                    {item.title}
                  </h3>

                  {/* Star Ratings */}
                  <div className="flex items-center gap-1.5 text-xs">
                    {renderStars(item.stars)}
                    <span className="text-[#007185] hover:text-[#febd69] font-medium text-[11px] cursor-pointer">
                      {item.reviewsCount}
                    </span>
                  </div>

                  {/* Price & Zero Subscription Tag */}
                  <div className="pt-1">
                    <div className="flex items-baseline gap-1">
                      <span className="text-xs font-bold text-white">$</span>
                      <span className="text-xl font-black text-white">{item.price.replace('$', '')}</span>
                      <span className="text-[11px] text-emerald-400 font-semibold ml-1">
                        (No Subscriptions)
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 font-mono">
                      {item.priceSub}
                    </p>
                  </div>

                  {/* Delivery & Stock */}
                  <div className="space-y-0.5 text-[11px]">
                    <p className="text-slate-300 font-medium">
                      {item.delivery}
                    </p>
                    <p className="text-[#007600] font-bold text-xs">
                      In Stock (Target Node Ready)
                    </p>
                  </div>

                </div>

                {/* Buy Button */}
                <div className="pt-4 mt-2 border-t border-[#2d3b4e]">
                  {item.isPrimaryAction ? (
                    <button
                      onClick={() => onTriggerMigration()}
                      disabled={isMigrating}
                      className="w-full btn-amazon-primary text-xs font-bold py-2 shadow-sm"
                    >
                      <Zap size={13} />
                      <span>{isMigrating ? 'Executing...' : '1-Click Failover'}</span>
                    </button>
                  ) : (
                    <button
                      onClick={() => onNavigateTab(item.actionTab)}
                      className="w-full btn-amazon-secondary text-xs font-bold py-1.5 shadow-sm"
                    >
                      <span>{item.actionText}</span>
                    </button>
                  )}
                </div>

              </div>
            );
          })}
        </div>

      </div>

    </section>
  );
}
