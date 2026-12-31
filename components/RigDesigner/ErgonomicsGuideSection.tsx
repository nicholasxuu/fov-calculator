import React from 'react';
import styles from '../../styles/RigDesigner.module.css';

interface ErgoIssueDoc {
  title: string;
  severity: 'error' | 'warning' | 'info';
  badge: string;
  visualCue: string;
  threshold: string;
  impact: string;
  fix: string;
}

interface ErgoModuleDoc {
  id: string;
  index: string;
  title: string;
  subtitle: string;
  principle: string;
  issues: ErgoIssueDoc[];
}

const ERGO_DOC_MODULES: ErgoModuleDoc[] = [
  {
    id: 'seat',
    index: '01',
    title: '座椅位置（先定驾驶者基准坐标）',
    subtitle: '底盘中/后横梁 · 增高型材（30–90 mm）· 座椅自身坐垫高 · 滑轨前后',
    principle:
      '座椅是整套人机坐标系的原点。工具将坐垫最终高度拆解为「底盘横梁顶面 + 座椅增高型材 + 座椅自身坐垫高度（兼容电动升降）」，再结合驾驶坐姿（拉力 11° / GT3 16° / 方程式大仰角）与身高、腿长、臂长反推出髋关节、肩关节与人眼三维基准点，后续方向盘、踏板与显示器全部以此基准联动。',
    issues: [
      {
        title: '大腿深压座椅前缘',
        severity: 'error',
        badge: '大腿挤压',
        visualCue: '对应侧大腿标红',
        threshold: '大腿下沿（按 66 → 52 mm 软组织半径）压入座椅前缘加厚坐垫超过 24 mm',
        impact:
          '超过大腿肌肉与海绵坐垫的舒适形变余量，踩刹车或油门时腿后侧被椅唇顶死，重刹踩不满且久坐易发麻。',
        fix: '优先在「踏板模块」拉近或抬高踏板；也可适当降低座椅增高型材规格或调低座椅自身高度。',
      },
      {
        title: '座椅基准变动诱发连锁失配',
        severity: 'info',
        badge: '基准联动',
        visualCue: '同步影响手 / 脚 / 眼高',
        threshold: '滑轨前后或增高型材变更后，髋、肩、眼坐标整体平移',
        impact:
          '若未先固定座椅就反复调整其他部件，极易连锁触发盘顶够不着、踩到底过伸、膝盖顶横梁或眼高偏离屏幕中心。',
        fix: '按右侧面板顺序先定好「5. 座椅模块」，再依次微调方向盘立柱、踏板与显示器。',
      },
    ],
  },
  {
    id: 'wheel',
    index: '02',
    title: '方向盘位置（立柱 · 平横梁 · 基座倾角）',
    subtitle: '260–360 mm 可调盘径与凹度/Hub 偏置 · 平装横梁 + 可调倾角转接支架 · ±360° 三维双臂 IK',
    principle:
      '基于所选直驱基座真实机身长度、快拆轴长与转接支架高度反算出方向盘盘心位置；通过三维双骨逆向运动学（3D 2-Bone IK）模拟 -360° 至 +360° 全行程转向（±145° 内保持 9/3 点固定握姿，超过 145° 过渡为顺滑交叉换手），并对斜躺躯干胸廓、可调肚腩椭球与双侧大腿建立三维碰撞包络。「一键检查」会以 5° 步长完整扫查 -360° 至 +360° 全部转向角。',
    issues: [
      {
        title: '转向时手臂与胸腹 / 肚腩 / 大腿干涉',
        severity: 'error',
        badge: '手臂干涉',
        visualCue: '碰撞侧手臂半透明标红',
        threshold: '任意转向角（-360° ~ +360°）下手臂到躯干胸廓、肚腩椭球或大腿表面最小净空 < 0 mm（舒适推荐 ≥ 18 mm）',
        impact:
          '大角度打方向或交叉换手（尤其 90°–260° 过弯/救车）时手肘、前臂或手腕擦撞胸腹/肚腩/大腿，动作卡顿无法连续快速回正。',
        fix: '在「方向盘立柱模块」将立柱适当往前移，或微抬平横梁高度；同时在「人体数据」校准真实肚腩厚度。',
      },
      {
        title: '转 90° 上手过直 / 够不到盘顶',
        severity: 'error',
        badge: '手臂够不着',
        visualCue: '过伸侧手臂半透明标红',
        threshold: '回正推荐肘角 90°–130°；转 90° 抓 12 点盘顶时臂展余量 < 14 mm 或肘角 > 156°（任意角 > 160° / 余量 < 12 mm）',
        impact:
          '方向盘偏远，转 90° 时上方手肘被迫拉直、肩部被迫离开椅背，连续弯角与大扭矩直驱反打时明显乏力。',
        fix: '将方向盘立柱往座椅方向拉近、前移座椅滑轨，或略微增大基座转接支架倾角让盘顶更贴近手臂圆弧。',
      },
      {
        title: '膝盖顶到方向盘平横梁',
        severity: 'warning',
        badge: '膝盖干涉',
        visualCue: '净空卡片变黄 / 变红',
        threshold: '立柱截面处膝盖/大腿上沿距平横梁底面净空 < 20 mm 警告，< 5 mm 判定直接顶腿（舒适推荐 ≥ 40 mm）',
        impact:
          '抬脚切换油门/刹车或踩离合时膝盖频繁磕碰铝型材平横梁底面，限制腿部抬升空间。',
        fix: '调高「方向盘平横梁高度」或微降踏板高度；注意立柱高度不要低于滑块橙色安全下限标记，以免反向压低横梁。',
      },
    ],
  },
  {
    id: 'pedal',
    index: '03',
    title: '踏板位置（托盘高度 · 前后距离 · 倾角 · 踏板几何）',
    subtitle: '区分 P2000 (90°) / Sprint (82°) / SR-P (70°) · 方案 A 生物力学模型',
    principle:
      '不同品牌踏板的面板与底板夹角不同（如 Simagic P2000 垂直 90°、Heusinkveld 82°、Moza SR-P 约 70°），软件默认迭代反解托盘倾角（支持负倾角前倾）使自然放脚时脚底与小腿严格呈 90°。踩踏采用「方案 A」生物力学：油门始终脚跟固定、纯脚踝转动（大腿和膝盖不动）；刹车与离合支持切换「脚跟固定」或「重刹发力（腿推微伸膝，脚跟前移约 76% 行程）」。「一键检查」会自动遍历左离合、左刹车、右刹车、右油门在 0% 与 100% 踩到底的全部组合。',
    issues: [
      {
        title: '腿长不够 / 踩到底膝盖过伸',
        severity: 'error',
        badge: '腿长不够',
        visualCue: '整条腿半透明标红',
        threshold: '自然放脚推荐膝角 118°–152°，踩到底推荐 ≤ 160°；若膝角 > 168° 或髋到踝余量 < 8 mm 触发报错',
        impact:
          '踩到底时腿部接近完全锁死伸直，重刹无法靠股四头肌稳定发力，且长期锁膝踩高压液压/称重刹车易伤膝盖。',
        fix: '在「踏板模块」减小踏板前后位置（往座椅拉近），或适当将座椅滑轨前移。',
      },
      {
        title: '脚底与小腿呈锐角（背屈过度）',
        severity: 'error',
        badge: '踝角锐角',
        visualCue: '小腿与脚半透明标红',
        threshold: '小腿轴线与脚底平面夹角 < 90°（舒适范围 90°–118°）',
        impact:
          '放脚时脚尖被迫向上勾起，小腿前侧胫骨肌持续紧张酸痛，松踏板时难以彻底回弹，极易无意识误带刹车或油门。',
        fix: '减小（或调成负值前倾）踏板托盘倾角，或直接点击倾角滑块下方的「90°踝推荐」标签一键复位。',
      },
      {
        title: '脚跟固定踩到底脚踝过伸',
        severity: 'warning',
        badge: '脚踝过伸',
        visualCue: '小腿与脚半透明标红',
        threshold: '脚跟不离板踩到底时踝角 > 126°，或脚跟到前脚掌触点拉伸距离 > 136 mm',
        impact:
          '必须踮脚尖甚至抬起脚跟才能把长行程踏板踩满，精细控油（Trail Throttle）和跟趾动作难以稳定控制。',
        fix: '略微增大踏板托盘倾角、微拉近踏板前后位置，或针对重刹/离合切换为「重刹发力（腿推微伸膝）」评估。',
      },
      {
        title: '踏板偏远 / 偏低导致大腿压椅唇',
        severity: 'error',
        badge: '大腿挤压',
        visualCue: '对应侧大腿标红',
        threshold: '踏板过低或过远拉低大腿夹角，导致大腿底面压入座椅前缘 > 24 mm',
        impact:
          '看似腿能伸到，但实际发力时坐垫前缘顶住大腿下侧，导致重刹行程后段踩不满。',
        fix: '适当抬高踏板支架立柱 / L 板孔位高度，或拉近踏板前后距离。',
      },
    ],
  },
  {
    id: 'monitor',
    index: '04',
    title: '显示器位置（单屏 / 三屏 · 眼屏距 · 高度 · 俯仰）',
    subtitle: '以人眼三维坐标锚定 · 曲面弦长/矢高建模 · 独立半透明落地支架',
    principle:
      '显示器与独立落地支架直接锚定在由座椅反推的人眼坐标前方，按真实尺寸、比例、曲率半径（平面 / 1000R–1800R）、三屏夹角及高度微调构建精确三维曲面，实时计算中屏与左右副屏到支架 5 大区域（直驱基座/方向盘、立柱、平横梁/转接架、踏板架、底框主梁）的最小空间净空与碰撞状态。',
    issues: [
      {
        title: '直驱基座尾部或快拆轴撞屏',
        severity: 'error',
        badge: '屏幕干涉',
        visualCue: '基座/屏幕标红 + 顶栏警告',
        threshold: '基座机身或延长轴与中屏面板/外壳三维重叠（净空 ≤ 0 mm）',
        impact:
          '眼屏距拉近（如 55–68 cm）追求大 FOV 时，长机身直驱基座尾部容易顶到中屏背面或下边框，无法落位。',
        fix: '在「显示器模块」调高显示器高度微调（让屏幕下沿越过基座，并在游戏内配合设置 Tilt / 地平线高度），或适当增大眼屏距。',
      },
      {
        title: '三屏副屏或中屏与立柱 / 横梁 / 踏板架干涉',
        severity: 'error',
        badge: '屏幕干涉',
        visualCue: '对应支架部位标红提示',
        threshold: '左/右副屏内折翼面或中屏与方向盘立柱、平横梁、高脚踏板架重叠',
        impact:
          '大夹角三屏（60°–75°）放得过近、过低，或方程式高踏板配置下，屏幕支架或侧屏下沿容易与铝型材立柱和踏板架打架。',
        fix: '适度减小三屏夹角、拉大眼屏距、抬高屏幕高度，或在立柱模块改用同宽顶装以收窄横向占地。',
      },
      {
        title: '三屏高度偏移后的物理俯仰折角',
        severity: 'info',
        badge: '视觉对齐提示',
        visualCue: '开启自动俯仰时 3D 实时预览',
        threshold: '单屏可自由俯仰；三屏物理倾角建议 ≤ 6°',
        impact:
          '当三屏整体上下偏移并物理前倾/后仰超过约 6° 时，左右副屏外端会随倾角明显下沉或上翘，画面接缝处产生折角感。',
        fix: '三屏大高度偏移时建议取消「高度偏移时自动俯仰对准人眼」，保持屏幕垂直，仅在游戏内调整地平线高度与俯仰角。',
      },
    ],
  },
  {
    id: 'structure',
    index: '05',
    title: '底盘与结构联动防错约束',
    subtitle: '日字底盘（默认 500 mm 宽）· 顶装/外侧立柱联动 · 立柱安全下限',
    principle:
      '为避免纸面设计能画出来、实际买型材装不上的问题，求解器在各模块之间加入了物理装配约束，修改任意参数均双侧镜像同步并即时更新 BOM 下料尺寸。',
    issues: [
      {
        title: '方向盘立柱低于安全下限压低横梁',
        severity: 'warning',
        badge: '装配防错',
        visualCue: '立柱高度滑块橙色刻度警示',
        threshold: '立柱顶面须高于平横梁上沿至少 15 mm 以保证角件/夹板锁紧空间',
        impact:
          '若把方向盘立柱调得过矮并越过橙色下限标记，系统会自动将平横梁向下压进立柱范围内，可能连锁引起膝盖净空不足或手臂偏低。',
        fix: '保持立柱高度不低于滑块上的橙色安全下限，或点击蓝色「推荐」标签快速恢复合理高度。',
      },
      {
        title: '立柱装法自动联动平横梁下料与侧向干涉',
        severity: 'info',
        badge: 'BOM 联动',
        visualCue: '3D 实时切换外侧齐底 / 夹板',
        threshold: '同宽顶装 = 底盘内宽；外侧双排角件 = 底盘外宽；外侧夹转接板 = 底盘外宽 + 2 × 板厚',
        impact:
          '外侧齐底装虽增强刚性且增加立柱高度（+主梁高），但会让两侧立柱外扩，可能更接近三屏副屏或室内过道空间。',
        fix: '选定立柱安装与固定方式后，结合「一键检查」复核三屏净空，再直接导出 BOM 清单采购型材。',
      },
    ],
  },
];

export const ErgonomicsGuideSection: React.FC = React.memo(function ErgonomicsGuideSection() {
  return (
    <section className={styles.guideCard} aria-label="人体工学检查项目与原理说明">
      <div className={styles.guideHeader}>
        <div>
          <h2 className={styles.guideTitle}>人体工学检查项目与原理说明</h2>
          <p className={styles.guideIntro}>
            点击右上角 <strong>「一键检查」</strong> 时，系统会自动遍历全行程转向角（-360° ~ +360°，每 5° 步长）、全部踏板脚位（0% ~ 100%）与显示器空间关系；命中任一告警项后点击卡片，3D 视图会自动切换到出问题的姿势与观察视角，并用半透明红色高亮对应身体部位或干涉型材。
          </p>
        </div>
        <div className={styles.guideLegend}>
          <span className={`${styles.guideLegendItem} ${styles.guideBadgeError}`}>
            标红报错：存在物理干涉 / 够不到 / 过压
          </span>
          <span className={`${styles.guideLegendItem} ${styles.guideBadgeWarn}`}>
            黄色警告：接近极限 / 净空偏小
          </span>
          <span className={`${styles.guideLegendItem} ${styles.guideBadgeInfo}`}>
            蓝色提示：结构联动 / 调校原则
          </span>
        </div>
      </div>

      <div className={styles.guideModuleList}>
        {ERGO_DOC_MODULES.map((mod) => (
          <article key={mod.id} className={styles.guideModule}>
            <div className={styles.guideModuleHead}>
              <span className={styles.guideModuleNum}>{mod.index}</span>
              <div className={styles.guideModuleTitleWrap}>
                <h3 className={styles.guideModuleTitle}>{mod.title}</h3>
                <span className={styles.guideModuleSub}>{mod.subtitle}</span>
              </div>
            </div>

            <p className={styles.guidePrinciple}>
              <strong>解算原理：</strong>
              {mod.principle}
            </p>

            <div className={styles.guideIssueGrid}>
              {mod.issues.map((item) => {
                const badgeClass =
                  item.severity === 'error'
                    ? styles.guideBadgeError
                    : item.severity === 'warning'
                      ? styles.guideBadgeWarn
                      : styles.guideBadgeInfo;
                return (
                  <div key={item.title} className={styles.guideIssueCard}>
                    <div className={styles.guideIssueTop}>
                      <span className={`${styles.guideBadge} ${badgeClass}`}>
                        {item.badge}
                      </span>
                      <strong className={styles.guideIssueTitle}>{item.title}</strong>
                    </div>
                    <div className={styles.guideIssueCue}>
                      3D 提示：{item.visualCue}
                    </div>
                    <dl className={styles.guideIssueMeta}>
                      <div className={styles.guideMetaRow}>
                        <dt>触发判定</dt>
                        <dd>{item.threshold}</dd>
                      </div>
                      <div className={styles.guideMetaRow}>
                        <dt>体感影响</dt>
                        <dd>{item.impact}</dd>
                      </div>
                      <div className={styles.guideMetaRow}>
                        <dt>调整方向</dt>
                        <dd>{item.fix}</dd>
                      </div>
                    </dl>
                  </div>
                );
              })}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
});
