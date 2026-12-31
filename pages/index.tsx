import dynamic from 'next/dynamic'
import Link from 'next/link'

import type { NextPage } from 'next'
import Head from 'next/head'
import { useEffect, useState, useRef } from 'react'
import { Selector, Form, Slider, Button, Input, Toast } from 'antd-mobile';
import { GoogleAnalytics } from '@next/third-parties/google'


import { useTranslation } from 'react-i18next';
import i18n from '../src/i18n';
import styles from '../styles/Home.module.css'
import { t } from 'i18next';
import React from 'react';
import { useStickyState, setFreezeStickyWrites } from '../utils/useStickyState';
import { GameList } from '../src/games';
import { parseShareUrl, syncQueryToConfig } from '../utils/shareUrl';
import { Fov3DCanvas, Fov3DCanvasHandle } from '../components/Fov3D/Fov3DCanvas';
import { syncFovMonitorToSavedRig } from '../components/RigDesigner/rigStorageSync';


// ===== 画布和显示相关常量 =====
const CANVAS_WIDTH = 600;
const CANVAS_HEIGHT = 578;
// 布局断点，都要与 Home.module.css 保持一致。
// 画布 600 + 表单 360 并排需要 960，低于这个宽度表单会被挤到画布下面，
// 所以改用「画布 + 设置区」分栏，由 FAB 开关。
const SIDE_BY_SIDE_MIN_WIDTH = 960;
const SETTINGS_DRAWER_WIDTH = 400;      // 左右分栏时设置区的宽度
const MIN_CANVAS_PANE_WIDTH = 390;      // 画布那一栏至少要留出的宽度（手机宽度）
// 左右分栏后画布栏保不住手机宽度时，改成上下分栏
const SPLIT_LAYOUT_MAX_WIDTH = MIN_CANVAS_PANE_WIDTH + SETTINGS_DRAWER_WIDTH - 1;

// ===== 上下分栏的分割线 =====
const DEFAULT_SPLIT_RATIO = 0.6;        // 画布占的高度比例
const MIN_SPLIT_RATIO = 0.25;
const MAX_SPLIT_RATIO = 0.8;
// 窄屏时把画布右侧的车尾裁掉，核心区域（显示器 + 驾驶员）相应放大约 1.36 倍。
// 头部固定画在 x=333，440 还能留出约 100px 车身；再窄就只剩显示器孤零零一条了。
const MOBILE_CANVAS_WIDTH = 440;

// ===== 设置面板自动弹出相关常量 =====
const AUTO_OPEN_BOTTOM_SLACK = 8;      // 距页面底部这么近就算「滚到底了」
// 页面可滚动距离不足这么多时一律不自动弹出。否则页面本来就没什么可滚的，
// 「已经在底部」从一开始就成立，overlay 会弹出来再也关不掉，画布被永久遮住。
const AUTO_OPEN_MIN_SCROLLABLE = 120;
const CANVAS_PADDING = 0; // canvas边缘留白
const BACKGROUND_COLOR = '#ffffff';
const TEXT_COLOR = '#666666';

// ===== 图片尺寸常量 =====
const ORIGINAL_TOP_IMAGE_WIDTH = 600;
const ORIGINAL_TOP_IMAGE_HEIGHT = 289;
const ORIGINAL_SIDE_IMAGE_HEIGHT = 289;
const SIDE_IMAGE_START_Y = ORIGINAL_TOP_IMAGE_HEIGHT; // side image在canvas中的起始Y坐标

// ===== 车辆和人头位置常量 =====
const CAR_LENGTH = 424; // centimetres, used to calculate scale for monitors
const HEAD_NORM_X = 0.555; // 头部X位置的归一化值 (0-1)
const HEAD_NORM_TOP_Y = 0.67; // 头部在俯视图中Y位置的归一化值 (0-1)
const HEAD_NORM_SIDE_Y = 0.49; // 头部在侧视图中Y位置的归一化值 (0-1)
const HEAD_SIZE = 6; // 头部圆点的半径
const xOffset = 0; // X轴偏移量

// ===== 显示器绘制相关常量 =====
const MONITOR_COLOR = '#f00';
const MONITOR_THICKNESS = 5;

// ===== 绘图样式常量 =====
const ALPHA_SEMI_TRANSPARENT = 0.5;
const ALPHA_TRANSPARENT = 0.7;
const ALPHA_OPAQUE = 1;
const LINE_WIDTH_THIN = 1;
const DASH_PATTERN = [5, 5]; // 虚线样式

// ===== 文本和标注相关常量 =====
const TEXT_SIZE = 10;
const FONT_SIZE_SPEC = 15;
const FONT_FAMILY = "Arial";
const WATERMARK_TEXT = "fovcalc.xusf.xyz";
const HINT_ICON_COLOR = '#1677ff'; // 提示图标颜色，与 antd-mobile primary 一致

// ===== 标注边距和偏移量常量 =====
const ANNOTATION_MARGIN_LEFT_RIGHT = 50; // 左右标注需要的空间
const ANNOTATION_MARGIN_TOP_BOTTOM = 10; // 上下方向的标注空间
const DISTANCE_LINE_GAP_NEAR = 32; // 距离线靠近头部的间隙
const DISTANCE_LINE_GAP_FAR = 5; // 距离线远离头部的间隙
const DISTANCE_TEXT_OFFSET = 5; // 距离文本的偏移
const CALIBRATION_LINE_LENGTH = 20; // 校准线的长度
const ANGLE_TEXT_OFFSET_X = -30; // 角度文本X偏移
const ANGLE_TEXT_OFFSET_Y = 0; // 角度文本Y偏移
const SPEC_TEXT_OFFSET_X = 10; // 规格文本X偏移
const SPEC_TEXT_LINE1_OFFSET_Y = 30; // 规格文本第一行Y偏移
const SPEC_TEXT_LINE2_OFFSET_Y = 10; // 规格文本第二行Y偏移
const SPEC_TEXT_LINE3_OFFSET_Y = 10; // 规格文本第三行Y偏移（在headSY下方）
const WATERMARK_TOP_Y = 15; // 水印顶部Y位置
const WATERMARK_EDGE_MARGIN = 10; // 水印距画布右边缘的距离
const SIDE_MONITOR_CALIBRATION_OFFSET = 12; // 侧视图显示器校准线偏移

// ===== 距离和FOV相关常量 =====
const MIN_DISTANCE_TO_SCREEN = 10; // 最小屏幕距离（厘米）
const MAX_DISTANCE_TO_SCREEN = 400; // 最大屏幕距离（厘米）
const GT7_TARGET_VFOV = 55; // GT7车内视角固定垂直FOV（度）
const GT7_BINARY_SEARCH_ITERATIONS = 50; // GT7模式二分查找迭代次数
const GT7_FOV_TOLERANCE = 0.1; // GT7 FOV容差（度）
const GT7_DISTANCE_UPDATE_THRESHOLD = 0.5; // GT7距离更新阈值（厘米）

// ===== 距离滑块非线性映射常量 =====
// 实际值范围: 10-400, 滑块值范围: 0-100
const SLIDER_RANGE1_DISTANCE_MIN = 10;  // 第一段距离最小值
const SLIDER_RANGE1_DISTANCE_MAX = 50;  // 第一段距离最大值
const SLIDER_RANGE1_SLIDER_MIN = 0;     // 第一段滑块最小值
const SLIDER_RANGE1_SLIDER_MAX = 10;    // 第一段滑块最大值

const SLIDER_RANGE2_DISTANCE_MIN = 50;  // 第二段距离最小值
const SLIDER_RANGE2_DISTANCE_MAX = 100; // 第二段距离最大值
const SLIDER_RANGE2_SLIDER_MIN = 10;    // 第二段滑块最小值
const SLIDER_RANGE2_SLIDER_MAX = 70;    // 第二段滑块最大值

const SLIDER_RANGE3_DISTANCE_MIN = 100; // 第三段距离最小值
const SLIDER_RANGE3_DISTANCE_MAX = 200; // 第三段距离最大值
const SLIDER_RANGE3_SLIDER_MIN = 70;    // 第三段滑块最小值
const SLIDER_RANGE3_SLIDER_MAX = 90;    // 第三段滑块最大值

const SLIDER_RANGE4_DISTANCE_MIN = 200; // 第四段距离最小值
const SLIDER_RANGE4_DISTANCE_MAX = 400; // 第四段距离最大值
const SLIDER_RANGE4_SLIDER_MIN = 90;    // 第四段滑块最小值
const SLIDER_RANGE4_SLIDER_MAX = 100;   // 第四段滑块最大值

// ===== UI控件范围常量 =====
const MIN_TRIPLE_MONITOR_ANGLE = 0;     // 三联屏最小角度
const MAX_TRIPLE_MONITOR_ANGLE = 90;    // 三联屏最大角度
const MIN_SCREEN_SIZE = 5;              // 最小屏幕尺寸（英寸）
const MAX_SCREEN_SIZE = 110;            // 最大屏幕尺寸（英寸）
const MIN_MONITOR_HEIGHT_OFFSET = -20;  // 显示器高度微调下限（厘米）
const MAX_MONITOR_HEIGHT_OFFSET = 30;   // 显示器高度微调上限（厘米）
const SLIDER_VALUE_MIN = 0;             // 滑块最小值
const SLIDER_VALUE_MAX = 100;           // 滑块最大值

// ===== 分辨率与PPD相关常量 =====
const DEFAULT_RESOLUTION_W = 1920;      // 默认横向像素
const DEFAULT_RESOLUTION_H = 1080;      // 默认纵向像素
const MIN_RESOLUTION = 1;               // 最小像素数（避免除零）
// 各画面比例下单块屏幕的常用分辨率档位，value 格式为 "宽x高"，"0x0" 表示自定义。
// 冷门分辨率不列在这里，交给自定义输入。
const RESOLUTION_PRESETS: Record<string, string[]> = {
  "4:3": ["1024x768", "1600x1200"],
  "5:4": ["1280x1024"],
  "16:10": ["1920x1200", "2560x1600", "3840x2400"],
  "16:9": ["1920x1080", "2560x1440", "3840x2160"],
  "21:9": ["2560x1080", "3440x1440", "3840x1600"],
  "32:9": ["3840x1080", "5120x1440"],
};
const CUSTOM_RESOLUTION_VALUE = "0x0";
const TV_SCREEN_SIZE = 42;              // 42英寸及以上按电视处理，默认推荐该比例下最高的4K档位

// 给定比例和屏幕尺寸下推荐的分辨率。电视尺寸推荐横向像素最多的档位（16:9 即 4K），
// 显示器尺寸推荐入门档位。没有档位（自定义比例）时返回 null。
const getRecommendedResolution = (presets: string[], screenSize: number): string | null => {
  if (presets.length === 0) return null;
  if (screenSize < TV_SCREEN_SIZE) return presets[0];
  return presets.reduce((best, preset) =>
    Number(preset.split("x")[0]) > Number(best.split("x")[0]) ? preset : best);
}

// ===== 最低PPD模式常量 =====
const DEFAULT_MIN_PPD = 40;             // 最低PPD默认值
const MIN_MIN_PPD = 10;                 // 最低PPD可设的下限
const MAX_MIN_PPD = 200;                // 最低PPD可设的上限

// ===== 单位转换常量 =====
const INCH_TO_CM = 2.54;                // 英寸到厘米的转换系数
const DEGREES_TO_RADIANS = Math.PI / 180; // 角度到弧度的转换系数
const FULL_CIRCLE_DEGREES = 360;        // 一个完整圆的角度

// ===== 游戏FOV计算常量 =====
// Codemasters F1 系列
const CMF1_BASE_ANGLE = 77;             // CM F1 基准角度
const CMF1_16_18_SCALE = 0.05;          // CM F1 2016-2018 缩放系数
const CMF1_16_18_MIN = -1;              // CM F1 2016-2018 最小值
const CMF1_16_18_MAX = 1;               // CM F1 2016-2018 最大值
const CMF1_19_20_SCALE = 0.1;           // CM F1 2019-2020 缩放系数
const CMF1_19_20_MIN = -10;             // CM F1 2019-2020 最小值
const CMF1_19_20_MAX = 10;              // CM F1 2019-2020 最大值
const CMF1_21_SCALE = 1;                // CM F1 2021 缩放系数
const CMF1_21_MIN = -20;                // CM F1 2021 最小值
const CMF1_21_MAX = 20;                 // CM F1 2021 最大值

// GTR2 和 Race07
const GTR2_VFOV_DIVISOR = 58;           // GTR2 垂直FOV除数
const GTR2_MIN = 0.5;                   // GTR2 最小值
const GTR2_MAX = 1.5;                   // GTR2 最大值
const RACE07_VFOV_DIVISOR = 58;         // Race07 垂直FOV除数
const RACE07_MIN = 0.4;                 // Race07 最小值
const RACE07_MAX = 1.5;                 // Race07 最大值

// Dirt Rally
const DIRT_RALLY_MIN_VFOV = 30;         // Dirt Rally 最小垂直FOV
const DIRT_RALLY_MAX_VFOV = 70;         // Dirt Rally 最大垂直FOV
const DIRT_RALLY_STEP = 5;              // Dirt Rally FOV步进值

// top view的安全区域
const TOP_VIEW_SAFE_AREA = {
  minX: 0,
  maxX: ORIGINAL_TOP_IMAGE_WIDTH,
  minY: 0,
  maxY: ORIGINAL_TOP_IMAGE_HEIGHT,
};

// side view的安全区域
const SIDE_VIEW_SAFE_AREA = {
  minX: 0,
  maxX: ORIGINAL_TOP_IMAGE_WIDTH,
  minY: SIDE_IMAGE_START_Y,
  maxY: SIDE_IMAGE_START_Y + ORIGINAL_SIDE_IMAGE_HEIGHT,
};


let headPositions = {
  normX: HEAD_NORM_X, // normalized value, 0-1
  normTY: HEAD_NORM_TOP_Y,
  normSY: HEAD_NORM_SIDE_Y,
  x: 0,
  ty: 0,
  sy: 0,
};
let carScale = 1;
let imageScale = 1; // 统一的图片缩放比例
// 窄屏上画布被 CSS 缩小，字号和文字偏移按同一系数放大，
// 保证文字在屏幕上的物理大小不随画布缩放而变小。
let fontScale = 1;
const scaledFont = (size: number) => `${(size * fontScale).toFixed(1)}px ${FONT_FAMILY}`;
const scaled = (value: number) => value * fontScale;

const getImage = (src: string) => new Promise<HTMLImageElement>((resolve) => {
  const topImage = new Image()
  topImage.src = src;
  topImage.onload = () => {
    resolve(topImage)
  }
})

const loadImage = async (ctx: CanvasRenderingContext2D, scale: number = 1) => {
  console.log('load images', 'scale:', scale)

  const currPath = `${window.location.protocol}//${window.location.hostname}:${window.location.port}/${window.location.pathname}`;
  const topImage = await getImage(`${currPath}/assets/images/brz_top.jpg`)
  const sideImage = await getImage(`${currPath}/assets/images/brz_side.jpg`)

  // fill canvas with white background
  ctx.globalAlpha = ALPHA_OPAQUE;
  ctx.fillStyle = BACKGROUND_COLOR;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  ctx.globalAlpha = ALPHA_SEMI_TRANSPARENT;

  // 原始head位置
  const originalHeadX = topImage.width * headPositions.normX;
  const originalHeadTY = topImage.height * headPositions.normTY;
  const originalHeadSY = sideImage.height * headPositions.normSY;

  // 缩放后的尺寸（两张图片使用统一缩放）
  const scaledTopWidth = topImage.width * scale;
  const scaledTopHeight = topImage.height * scale;
  const scaledSideWidth = topImage.width * scale;
  const scaledSideHeight = sideImage.height * scale;
  const scaledGap = 80 * scale;

  // 计算绘制位置，使head位置保持在原位
  // top view: 以head为中心缩放
  const topDrawX = originalHeadX - (originalHeadX * scale);
  const topDrawY = originalHeadTY - (originalHeadTY * scale);

  // side view: 以head为中心缩放
  const sideDrawX = originalHeadX - (originalHeadX * scale);
  const sideDrawY = topImage.height + 0 + originalHeadSY - (originalHeadSY * scale);

  ctx.drawImage(topImage, topDrawX, topDrawY, scaledTopWidth, scaledTopHeight);
  ctx.drawImage(sideImage, sideDrawX, sideDrawY, scaledSideWidth, scaledSideHeight);

  console.log(topImage.height, topImage.width)

  // head位置保持不变
  headPositions.x = originalHeadX;
  headPositions.ty = originalHeadTY;
  headPositions.sy = topImage.height + originalHeadSY;

  // carScale需要考虑缩放比例
  carScale = scaledTopWidth / CAR_LENGTH

  imageScale = scale;

  console.log('load images complete', 'carScale:', carScale)

}

const drawHeads = (ctx: CanvasRenderingContext2D) => {
  console.log("draw heads");
  ctx.globalAlpha = ALPHA_OPAQUE;
  ctx.fillStyle = MONITOR_COLOR;

  var pi2 = Math.PI * 2;
  var headX = headPositions.x + xOffset;
  var headTY = headPositions.ty;
  var headSY = headPositions.sy;

  ctx.beginPath();
  ctx.arc(headX, headTY, HEAD_SIZE, 0, pi2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(headX, headSY, HEAD_SIZE, 0, pi2);
  ctx.fill();

  ctx.save();
}

const drawVerticalArc = (
  ctx: CanvasRenderingContext2D,
  x: number,
  fromY: number,
  toY: number,
  radius: number,
) => {
  ctx.globalAlpha = ALPHA_TRANSPARENT;
  ctx.strokeStyle = MONITOR_COLOR;

  ctx.beginPath();
  const yLen = (toY - fromY) / 2;
  const angle = Math.asin(yLen / radius);
  const cosX = radius * Math.cos(angle);
  const centerX = x + cosX;
  const centerY = fromY + yLen;
  ctx.arc(centerX, centerY, radius, Math.PI - angle, Math.PI + angle, false);

  ctx.stroke();
}

const drawLine = (
  ctx: CanvasRenderingContext2D,
  x: number,
  fromY: number,
  toY: number,
) => {
  ctx.globalAlpha = ALPHA_TRANSPARENT;
  ctx.strokeStyle = MONITOR_COLOR;

  ctx.beginPath();
  ctx.moveTo(x, fromY);
  ctx.lineTo(x, toY);
  ctx.stroke();
}

const drawDistanceLine = (
  ctx: CanvasRenderingContext2D,
  topMonX: number,
  headX: number,
  headSY: number,
  distanceToScreen: number,
) => {
  ctx.globalAlpha = ALPHA_TRANSPARENT;
  ctx.strokeStyle = MONITOR_COLOR;

  ctx.setLineDash(DASH_PATTERN);
  ctx.beginPath();
  ctx.moveTo(topMonX, headSY);
  ctx.lineTo(headX - DISTANCE_LINE_GAP_NEAR, headSY);
  ctx.moveTo(headX - DISTANCE_LINE_GAP_FAR, headSY);
  ctx.lineTo(headX, headSY);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.globalAlpha = ALPHA_OPAQUE;
  ctx.font = scaledFont(TEXT_SIZE);
  ctx.fillText(`${distanceToScreen} cm`, topMonX + DISTANCE_TEXT_OFFSET, headSY - scaled(TEXT_SIZE) / 2)
}

const drawAngle = (
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  textOffsetX: number,
  textOffsetY: number,
  angleNum: number = 0,
  angleNumOffsetX: number = 0,
  forceShowLabel: boolean = false,
) => {
  ctx.globalAlpha = ALPHA_OPAQUE;
  ctx.strokeStyle = MONITOR_COLOR;

  ctx.lineWidth = LINE_WIDTH_THIN;
  ctx.beginPath();
  ctx.moveTo(centerX, centerY);
  ctx.lineTo(fromX, fromY);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(centerX, centerY);
  ctx.lineTo(toX, toY);
  ctx.stroke();

  if (fromX === toX || forceShowLabel) {
    ctx.globalAlpha = ALPHA_OPAQUE;
    ctx.font = scaledFont(TEXT_SIZE);
    ctx.fillText(`${angleNum}\u00b0`, centerX + scaled(textOffsetX + angleNumOffsetX), centerY + textOffsetY + scaled(TEXT_SIZE) / 2)
  }
}

const drawLengthCalibration = (
  ctx: CanvasRenderingContext2D,
  totalWidth: number,

  centerY: number,
  toX: number,
) => {
  ctx.globalAlpha = ALPHA_TRANSPARENT;
  ctx.strokeStyle = MONITOR_COLOR;

  ctx.lineWidth = LINE_WIDTH_THIN;

  ctx.setLineDash(DASH_PATTERN);
  ctx.beginPath();
  ctx.moveTo(toX, centerY - totalWidth / 2);
  ctx.lineTo(toX, centerY + totalWidth / 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.beginPath();
  ctx.moveTo(toX - CALIBRATION_LINE_LENGTH, centerY - totalWidth / 2);
  ctx.lineTo(toX + CALIBRATION_LINE_LENGTH, centerY - totalWidth / 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(toX - CALIBRATION_LINE_LENGTH, centerY + totalWidth / 2);
  ctx.lineTo(toX + CALIBRATION_LINE_LENGTH, centerY + totalWidth / 2);
  ctx.stroke();

  ctx.globalAlpha = ALPHA_OPAQUE;
  ctx.font = scaledFont(TEXT_SIZE);
  ctx.fillText(`${(totalWidth / carScale + 2).toFixed(1)} cm`, toX, centerY - totalWidth / 2 - scaled(TEXT_SIZE) / 2)
}

const drawSpecText = (
  ctx: CanvasRenderingContext2D,
  screenSize: number,
  isTripleMonitor: boolean,
  tripleMonitorAngle: number,
  aspectRatioA: number,
  aspectRatioB: number,
  curvature: number,
  headSY: number,
  ppd: number,
  monitorHeightOffset: number = 0,
  recommendedTiltDeg: number = 0,
) => {
  ctx.globalAlpha = ALPHA_OPAQUE;
  ctx.fillStyle = TEXT_COLOR;
  ctx.font = scaledFont(FONT_SIZE_SPEC);
  ctx.fillText(`${screenSize}${t("inch")} ${isTripleMonitor ? `${t("tripleMonitor")} ${tripleMonitorAngle}\u00B0 ${t("angle")}` : ""}`, SPEC_TEXT_OFFSET_X, headSY - scaled(SPEC_TEXT_LINE1_OFFSET_Y));
  ctx.fillText(`${aspectRatioA}:${aspectRatioB} ${curvature > 0 ? `${curvature}0R` : t("flat")}`, SPEC_TEXT_OFFSET_X, headSY - scaled(SPEC_TEXT_LINE2_OFFSET_Y));
  ctx.fillText(`${t("ppd")}: ${ppd.toFixed(1)}`, SPEC_TEXT_OFFSET_X, headSY + scaled(SPEC_TEXT_LINE3_OFFSET_Y));
  if (monitorHeightOffset !== 0) {
    ctx.fillText(
      `${monitorHeightOffset > 0 ? '+' : ''}${monitorHeightOffset}cm / ${t("tiltShort")} ${recommendedTiltDeg > 0 ? '+' : ''}${recommendedTiltDeg.toFixed(1)}\u00B0`,
      SPEC_TEXT_OFFSET_X,
      headSY + scaled(SPEC_TEXT_LINE3_OFFSET_Y + 20),
    );
  }
}

const drawWatermark = (ctx: CanvasRenderingContext2D, canvasWidth: number) => {
  ctx.globalAlpha = ALPHA_SEMI_TRANSPARENT;
  ctx.fillStyle = TEXT_COLOR;
  ctx.font = scaledFont(FONT_SIZE_SPEC);
  ctx.textAlign = 'right';
  ctx.fillText(WATERMARK_TEXT, canvasWidth - WATERMARK_EDGE_MARGIN, scaled(WATERMARK_TOP_Y));
  ctx.textAlign = 'center';
  ctx.fillText(WATERMARK_TEXT, canvasWidth / 2, CANVAS_HEIGHT - scaled(SPEC_TEXT_LINE2_OFFSET_Y));
  ctx.textAlign = 'left';
}

const drawMonitors = (
  ctx: CanvasRenderingContext2D,
  curveRadius: number, // cm
  isTripleMonitor: boolean,
  monitorInfo: any,
  displayPos: any,
  verticalAngleNum: number,
  horizontalSingleAngleNum: number,
  horizontalTripleAngleNum: number,
  totalWidth: number,
  distanceToScreen: number,
  monitorHeightOffset: number = 0,
  applyMonitorTilt: boolean = true,
) => {
  console.log("draw monitors");
  ctx.globalAlpha = ALPHA_SEMI_TRANSPARENT;
  ctx.strokeStyle = MONITOR_COLOR;

  const {
    headX,
    headTY,
    headSY,
    topMonX,
    sideMonX,
    monTY,
    monSY,
    monLeftY,
    monRightY,
    tripleAngle,
  } = displayPos;

  // side view, center monitor front (supports vertical height offset + optional tilt toward eye)
  const sideMonCenterY = monSY + monitorInfo.h / 2;
  const tiltRad =
    applyMonitorTilt && monitorHeightOffset !== 0
      ? Math.atan2(monitorHeightOffset, Math.max(distanceToScreen, 1))
      : 0;
  const halfH = monitorInfo.h / 2;
  const sideTopX = sideMonX + halfH * Math.sin(tiltRad);
  const sideTopY = sideMonCenterY - halfH * Math.cos(tiltRad);
  const sideBotX = sideMonX - halfH * Math.sin(tiltRad);
  const sideBotY = sideMonCenterY + halfH * Math.cos(tiltRad);

  ctx.lineWidth = MONITOR_THICKNESS;
  ctx.globalAlpha = ALPHA_TRANSPARENT;
  ctx.strokeStyle = MONITOR_COLOR;
  ctx.beginPath();
  ctx.moveTo(sideTopX, sideTopY);
  ctx.lineTo(sideBotX, sideBotY);
  ctx.stroke();

  const angleLabelOffsetY = (sideMonCenterY - headSY) * 0.25;
  drawAngle(
    ctx,
    headX,
    headSY,
    sideTopX,
    sideTopY,
    sideBotX,
    sideBotY,
    ANGLE_TEXT_OFFSET_X,
    angleLabelOffsetY,
    verticalAngleNum,
    0,
    true,
  );
  drawDistanceLine(ctx, topMonX, headX, headSY, distanceToScreen);

  // If monitor is vertically offset, draw a subtle dashed center sightline to the raised/lowered center
  if (monitorHeightOffset !== 0) {
    ctx.globalAlpha = ALPHA_SEMI_TRANSPARENT;
    ctx.strokeStyle = MONITOR_COLOR;
    ctx.lineWidth = LINE_WIDTH_THIN;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(headX, headSY);
    ctx.lineTo(sideMonX, sideMonCenterY);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const sideCalibX = Math.min(sideTopX, sideBotX) - SIDE_MONITOR_CALIBRATION_OFFSET;
  drawLengthCalibration(ctx, monitorInfo.h, sideMonCenterY, sideCalibX);

  // top view, center monitor
  ctx.lineWidth = MONITOR_THICKNESS;
  if (curveRadius <= 0) {
    drawLine(ctx, topMonX, monTY, monTY + monitorInfo.w);
  } else {
    drawVerticalArc(ctx, topMonX, monTY, monTY + monitorInfo.w, curveRadius * carScale);
  }
  drawAngle(ctx, headX, headTY, topMonX, monTY, topMonX, monTY + monitorInfo.w, ANGLE_TEXT_OFFSET_X, ANGLE_TEXT_OFFSET_Y, horizontalSingleAngleNum);

  let topViewSidePointX = topMonX - SIDE_MONITOR_CALIBRATION_OFFSET;

  if (isTripleMonitor) {
    // top view, left monitor
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.translate(topMonX + MONITOR_THICKNESS / 2, monLeftY);
    ctx.rotate(-tripleAngle * DEGREES_TO_RADIANS);
    ctx.translate(-topMonX - MONITOR_THICKNESS / 2, -monLeftY);
    ctx.lineWidth = MONITOR_THICKNESS;

    if (curveRadius <= 0) {
      drawLine(ctx, topMonX, monLeftY, monLeftY + monitorInfo.w);
    } else {
      drawVerticalArc(ctx, topMonX, monLeftY, monLeftY + monitorInfo.w, curveRadius * carScale);
    }

    // top view, right monitor
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.translate(topMonX + MONITOR_THICKNESS / 2, monRightY);
    ctx.rotate(tripleAngle * DEGREES_TO_RADIANS);
    ctx.translate(-topMonX - MONITOR_THICKNESS / 2, -monRightY);
    ctx.lineWidth = MONITOR_THICKNESS;

    if (curveRadius <= 0) {
      drawLine(ctx, topMonX, monRightY - monitorInfo.w, monRightY);
    } else {
      drawVerticalArc(ctx, topMonX, monRightY - monitorInfo.w, monRightY, curveRadius * carScale);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    const sinX = monitorInfo.w * Math.sin(tripleAngle * DEGREES_TO_RADIANS)
    const cosY = monitorInfo.w * Math.cos(tripleAngle * DEGREES_TO_RADIANS)
    drawAngle(ctx, headX, headTY, topMonX + sinX, monTY - cosY, topMonX + sinX, monTY + monitorInfo.w + cosY, ANGLE_TEXT_OFFSET_X, ANGLE_TEXT_OFFSET_Y, horizontalTripleAngleNum, 40);

    topViewSidePointX = topMonX + sinX;
  }

  drawLengthCalibration(ctx, totalWidth, headTY, topViewSidePointX);


}

// 屏幕的真实横向宽度（厘米），由对角线尺寸和画面比例推出
const getScreenRealWidth = (screenSize: number, aspectRatio: number) =>
  (INCH_TO_CM * screenSize) * (aspectRatio / Math.sqrt(1 + aspectRatio * aspectRatio))

// 中间屏幕正中心的 PPD（pixels per degree）。
// 屏幕中心正对眼睛，所以一个像素在中心张开的角度是 2*atan(pitch / (2*distance))，
// PPD 即该角度的倒数。曲面屏中心同样正对眼睛，公式不变。
const calcCenterPpd = (
  screenSize: number,
  aspectRatio: number,
  resolutionW: number,
  distanceToScreen: number,
) => {
  const pixelPitch = getScreenRealWidth(screenSize, aspectRatio) / Math.max(resolutionW, MIN_RESOLUTION);
  const pixelAngleDeg = 2 * Math.atan(pixelPitch / (2 * distanceToScreen)) / DEGREES_TO_RADIANS;
  return 1 / pixelAngleDeg;
}

// 达到指定 PPD 所需的最小观看距离（厘米）。PPD 随距离单调递增，
// 所以「最低PPD」等价于给 distanceToScreen 设一个下限。
const calcMinDistanceForPpd = (
  screenSize: number,
  aspectRatio: number,
  resolutionW: number,
  minPpd: number,
) => {
  const pixelPitch = getScreenRealWidth(screenSize, aspectRatio) / Math.max(resolutionW, MIN_RESOLUTION);
  const halfPixelAngleRad = (1 / minPpd) * DEGREES_TO_RADIANS / 2;
  const distance = pixelPitch / (2 * Math.tan(halfPixelAngleRad));
  return Math.min(Math.max(distance, MIN_DISTANCE_TO_SCREEN), MAX_DISTANCE_TO_SCREEN);
}

const getMonitor = (screenSize: number, aspectRatio: number, curveRadius: number, customCarScale?: number): any => {
  // 使用传入的carScale，如果没有传入则使用全局的
  const useCarScale = customCarScale !== undefined ? customCarScale : carScale;

  const realWidth = getScreenRealWidth(screenSize, aspectRatio)
  const realHeight = realWidth / aspectRatio
  const width = useCarScale * realWidth
  const height = useCarScale * realHeight

  const mon = {
    thickness: 0,
    h: 0,
    w: 0,
    curveAngle: 0,
  }
  if (curveRadius <= 0) {

    mon.h = height
    mon.w = width
  } else {
    mon.h = height
    console.log('real width', realWidth)
    const angle = realWidth / (curveRadius * 2 * Math.PI) * FULL_CIRCLE_DEGREES * DEGREES_TO_RADIANS
    console.log("angle", angle)
    const boxDepth = curveRadius - curveRadius * Math.cos(angle / 2)
    const boxWidth = curveRadius * Math.sin(angle / 2) * 2
    mon.thickness = boxDepth * useCarScale
    mon.w = boxWidth * useCarScale
    mon.curveAngle = angle
  }
  console.log("monitor info", mon)
  return mon
}

const calcAngleNum = (
  centerX: number,
  centerY: number,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number
): number => {
  if (fromX !== toX) {
    // won't calculate
    return -1
  }
  const yDiff = Math.abs(fromY - toY)
  const radius = Math.sqrt((fromX - centerX) ** 2 + (fromY - centerY) ** 2)
  const angle = Math.abs(Math.asin(yDiff / 2 / radius));
  const angleNum = angle / DEGREES_TO_RADIANS * 2;

  if (centerX < fromX) {
    return FULL_CIRCLE_DEGREES - angleNum;
  }
  return angleNum;
}

const calculateDisplayXYPos = (
  distanceToScreen: number,
  monitorInfo: any,
  tripleMonitorAngle: number,
  monitorHeightOffset: number = 0,
) => {
  var headX = headPositions.x + xOffset;
  var headTY = headPositions.ty;
  var headSY = headPositions.sy;

  var topMonX = headX - distanceToScreen * carScale + monitorInfo.thickness;
  var sideMonX = headX - distanceToScreen * carScale;

  var monTY = headTY - monitorInfo.w / 2;
  var monSY = headSY - monitorHeightOffset * carScale - monitorInfo.h / 2;
  var tripleAngle = tripleMonitorAngle;

  var monLeftY = headTY + monitorInfo.w / 2;
  var monRightY = headTY - monitorInfo.w / 2;

  return {
    headX,
    headTY,
    headSY,
    topMonX,
    sideMonX,
    monTY,
    monSY,
    monLeftY,
    monRightY,
    tripleAngle,
  }
}

// 计算需要的统一缩放比例，只有当drawMonitors超出安全区域时才缩放
const calculateRequiredScale = (
  displayPos: any,
  monitorInfo: any,
  isTripleMonitor: boolean,
  tripleMonitorAngle: number,
  distanceToScreen: number,
) => {
  const { topMonX, monTY, monSY, headX, headTY, headSY } = displayPos;

  // ===== 计算top view的monitor绘制边界 (俯视图) =====
  // 中间屏幕的边界
  let topCenterMinX = topMonX;
  let topCenterMaxX = headX;
  let topCenterMinY = monTY;
  let topCenterMaxY = monTY + monitorInfo.w;

  // 最终边界（包含三联屏）
  let topMinX = topCenterMinX;
  let topMaxX = topCenterMaxX;
  let topMinY = topCenterMinY;
  let topMaxY = topCenterMaxY;

  if (isTripleMonitor) {
    const sinX = monitorInfo.w * Math.sin(tripleMonitorAngle * DEGREES_TO_RADIANS);
    const cosY = monitorInfo.w * Math.cos(tripleMonitorAngle * DEGREES_TO_RADIANS);

    // 左右屏幕的Y方向边界
    const leftScreenMinY = monTY - cosY;
    const rightScreenMaxY = monTY + monitorInfo.w + cosY;
    topMinY = Math.min(topCenterMinY, leftScreenMinY);
    topMaxY = Math.max(topCenterMaxY, rightScreenMaxY);

    // 左右屏幕的X方向边界
    const leftScreenMinX = topMonX - sinX;  // 左屏幕向左延伸
    const rightScreenMaxX = topMonX + sinX; // 右屏幕向右延伸
    topMinX = Math.min(topCenterMinX, leftScreenMinX);
    topMaxX = Math.max(topCenterMaxX, rightScreenMaxX);
  }

  // 添加边距后的最终边界
  const topMinXWithMargin = topMinX - ANNOTATION_MARGIN_LEFT_RIGHT;
  const topMaxXWithMargin = topMaxX + ANNOTATION_MARGIN_LEFT_RIGHT;
  const topMinYWithMargin = topMinY - ANNOTATION_MARGIN_TOP_BOTTOM;
  const topMaxYWithMargin = topMaxY + ANNOTATION_MARGIN_TOP_BOTTOM;

  // ===== 计算side view的monitor绘制边界 (侧视图) =====
  const sideMinX = displayPos.sideMonX;
  const sideMaxX = headX;
  const sideMinY = monSY;
  const sideMaxY = monSY + monitorInfo.h;

  // 添加边距后的最终边界
  const sideMinXWithMargin = sideMinX - ANNOTATION_MARGIN_LEFT_RIGHT;
  const sideMaxXWithMargin = sideMaxX + ANNOTATION_MARGIN_LEFT_RIGHT;
  const sideMinYWithMargin = sideMinY - ANNOTATION_MARGIN_TOP_BOTTOM;
  const sideMaxYWithMargin = sideMaxY + ANNOTATION_MARGIN_TOP_BOTTOM;

  // ===== 计算需要的缩放比例 =====
  let scale = 1;

  // 检查top view的monitor是否超出安全区域
  const topExceedLeft = topMinXWithMargin < TOP_VIEW_SAFE_AREA.minX;
  const topExceedRight = topMaxXWithMargin > TOP_VIEW_SAFE_AREA.maxX;
  const topExceedTop = topMinYWithMargin < TOP_VIEW_SAFE_AREA.minY;
  const topExceedBottom = topMaxYWithMargin > TOP_VIEW_SAFE_AREA.maxY;

  if (topExceedLeft || topExceedRight || topExceedTop || topExceedBottom) {
    const topContentWidth = topMaxXWithMargin - topMinXWithMargin;
    const topContentHeight = topMaxYWithMargin - topMinYWithMargin;
    const safeWidth = TOP_VIEW_SAFE_AREA.maxX - TOP_VIEW_SAFE_AREA.minX - CANVAS_PADDING * 2;
    const safeHeight = TOP_VIEW_SAFE_AREA.maxY - TOP_VIEW_SAFE_AREA.minY - CANVAS_PADDING * 2;

    let scaleForWidth = 1;
    let scaleForHeight = 1;

    // 如果超出左边界或右边界，需要缩放宽度
    if (topExceedLeft || topExceedRight) {
      scaleForWidth = safeWidth / topContentWidth;
    }
    // 如果超出上边界或下边界，需要缩放高度
    if (topExceedTop || topExceedBottom) {
      scaleForHeight = safeHeight / topContentHeight;
    }

    scale = Math.min(scale, scaleForWidth, scaleForHeight);

    console.log('Top view needs scaling:', {
      contentSize: { width: topContentWidth, height: topContentHeight },
      safeSize: { width: safeWidth, height: safeHeight },
      bounds: { minX: topMinXWithMargin, maxX: topMaxXWithMargin, minY: topMinYWithMargin, maxY: topMaxYWithMargin },
      exceeds: { left: topExceedLeft, right: topExceedRight, top: topExceedTop, bottom: topExceedBottom },
      scaleForWidth,
      scaleForHeight,
      finalScale: scale
    });
  }

  // 检查side view的monitor是否超出安全区域
  const sideExceedLeft = sideMinXWithMargin < SIDE_VIEW_SAFE_AREA.minX;
  const sideExceedRight = sideMaxXWithMargin > SIDE_VIEW_SAFE_AREA.maxX;
  const sideExceedTop = sideMinYWithMargin < SIDE_VIEW_SAFE_AREA.minY;
  const sideExceedBottom = sideMaxYWithMargin > SIDE_VIEW_SAFE_AREA.maxY;

  if (sideExceedLeft || sideExceedRight || sideExceedTop || sideExceedBottom) {
    const sideContentWidth = sideMaxXWithMargin - sideMinXWithMargin;
    const sideContentHeight = sideMaxYWithMargin - sideMinYWithMargin;
    const safeWidth = SIDE_VIEW_SAFE_AREA.maxX - SIDE_VIEW_SAFE_AREA.minX - CANVAS_PADDING * 2;
    const safeHeight = SIDE_VIEW_SAFE_AREA.maxY - SIDE_VIEW_SAFE_AREA.minY - CANVAS_PADDING * 2;

    let scaleForWidth = 1;
    let scaleForHeight = 1;

    // 如果超出左边界或右边界，需要缩放宽度
    if (sideExceedLeft || sideExceedRight) {
      scaleForWidth = safeWidth / sideContentWidth;
    }
    // 如果超出上边界或下边界，需要缩放高度
    if (sideExceedTop || sideExceedBottom) {
      scaleForHeight = safeHeight / sideContentHeight;
    }

    scale = Math.min(scale, scaleForWidth, scaleForHeight);

    console.log('Side view needs scaling:', {
      contentSize: { width: sideContentWidth, height: sideContentHeight },
      safeSize: { width: safeWidth, height: safeHeight },
      bounds: { minX: sideMinXWithMargin, maxX: sideMaxXWithMargin, minY: sideMinYWithMargin, maxY: sideMaxYWithMargin },
      exceeds: { left: sideExceedLeft, right: sideExceedRight, top: sideExceedTop, bottom: sideExceedBottom },
      scaleForWidth,
      scaleForHeight,
      finalScale: scale
    });
  }

  // ===== 额外检查：确保缩放后monitor的X坐标不会是负数 =====
  // 这是最关键的检查，因为当距离很远时，monitor会超出左边界
  // 我们需要计算：缩放后的 headX - distanceToScreen * 缩放后的carScale 必须 >= 0
  // 即：originalHeadX - distanceToScreen * (scaledTopWidth / CAR_LENGTH) >= 0
  // 即：originalHeadX - distanceToScreen * (ORIGINAL_TOP_IMAGE_WIDTH * scale / CAR_LENGTH) >= 0
  // 即：scale <= originalHeadX * CAR_LENGTH / (distanceToScreen * ORIGINAL_TOP_IMAGE_WIDTH)

  const originalHeadX = ORIGINAL_TOP_IMAGE_WIDTH * HEAD_NORM_X;
  const maxScaleForPositiveX = (originalHeadX - ANNOTATION_MARGIN_LEFT_RIGHT) * CAR_LENGTH / (distanceToScreen * ORIGINAL_TOP_IMAGE_WIDTH);

  if (maxScaleForPositiveX < scale) {
    console.log('Scale limited by monitor X position:', {
      originalScale: scale,
      maxScaleForPositiveX,
      distanceToScreen,
      originalHeadX
    });
    scale = maxScaleForPositiveX;
  }

  console.log('Scale calculation:', {
    topBounds: {
      minX: topMinXWithMargin,
      maxX: topMaxXWithMargin,
      minY: topMinYWithMargin,
      maxY: topMaxYWithMargin
    },
    topExceeds: { topExceedLeft, topExceedRight, topExceedTop, topExceedBottom },
    sideBounds: {
      minX: sideMinXWithMargin,
      maxX: sideMaxXWithMargin,
      minY: sideMinYWithMargin,
      maxY: sideMaxYWithMargin
    },
    sideExceeds: { sideExceedLeft, sideExceedRight, sideExceedTop, sideExceedBottom },
    maxScaleForPositiveX,
    finalScale: scale
  });

  return scale;
}


const Home: NextPage = () => {
  const canvas = useRef<HTMLCanvasElement>(null)
  const fov3dRef = useRef<Fov3DCanvasHandle>(null)
  const previewContainerRef = useRef<HTMLDivElement>(null)

  const { t } = useTranslation();

  // 非线性滑块转换函数：距离值 -> 滑块值
  const distanceToSliderValue = (distance: number): number => {
    if (distance <= SLIDER_RANGE1_DISTANCE_MAX) {
      return ((distance - SLIDER_RANGE1_DISTANCE_MIN) / (SLIDER_RANGE1_DISTANCE_MAX - SLIDER_RANGE1_DISTANCE_MIN)) *
        (SLIDER_RANGE1_SLIDER_MAX - SLIDER_RANGE1_SLIDER_MIN) + SLIDER_RANGE1_SLIDER_MIN;
    } else if (distance <= SLIDER_RANGE2_DISTANCE_MAX) {
      return ((distance - SLIDER_RANGE2_DISTANCE_MIN) / (SLIDER_RANGE2_DISTANCE_MAX - SLIDER_RANGE2_DISTANCE_MIN)) *
        (SLIDER_RANGE2_SLIDER_MAX - SLIDER_RANGE2_SLIDER_MIN) + SLIDER_RANGE2_SLIDER_MIN;
    } else if (distance <= SLIDER_RANGE3_DISTANCE_MAX) {
      return ((distance - SLIDER_RANGE3_DISTANCE_MIN) / (SLIDER_RANGE3_DISTANCE_MAX - SLIDER_RANGE3_DISTANCE_MIN)) *
        (SLIDER_RANGE3_SLIDER_MAX - SLIDER_RANGE3_SLIDER_MIN) + SLIDER_RANGE3_SLIDER_MIN;
    } else {
      return ((distance - SLIDER_RANGE4_DISTANCE_MIN) / (SLIDER_RANGE4_DISTANCE_MAX - SLIDER_RANGE4_DISTANCE_MIN)) *
        (SLIDER_RANGE4_SLIDER_MAX - SLIDER_RANGE4_SLIDER_MIN) + SLIDER_RANGE4_SLIDER_MIN;
    }
  };

  // 非线性滑块转换函数：滑块值 -> 距离值
  const sliderValueToDistance = (sliderValue: number): number => {
    if (sliderValue <= SLIDER_RANGE1_SLIDER_MAX) {
      return SLIDER_RANGE1_DISTANCE_MIN +
        (sliderValue - SLIDER_RANGE1_SLIDER_MIN) / (SLIDER_RANGE1_SLIDER_MAX - SLIDER_RANGE1_SLIDER_MIN) *
        (SLIDER_RANGE1_DISTANCE_MAX - SLIDER_RANGE1_DISTANCE_MIN);
    } else if (sliderValue <= SLIDER_RANGE2_SLIDER_MAX) {
      return SLIDER_RANGE2_DISTANCE_MIN +
        (sliderValue - SLIDER_RANGE2_SLIDER_MIN) / (SLIDER_RANGE2_SLIDER_MAX - SLIDER_RANGE2_SLIDER_MIN) *
        (SLIDER_RANGE2_DISTANCE_MAX - SLIDER_RANGE2_DISTANCE_MIN);
    } else if (sliderValue <= SLIDER_RANGE3_SLIDER_MAX) {
      return SLIDER_RANGE3_DISTANCE_MIN +
        (sliderValue - SLIDER_RANGE3_SLIDER_MIN) / (SLIDER_RANGE3_SLIDER_MAX - SLIDER_RANGE3_SLIDER_MIN) *
        (SLIDER_RANGE3_DISTANCE_MAX - SLIDER_RANGE3_DISTANCE_MIN);
    } else {
      return SLIDER_RANGE4_DISTANCE_MIN +
        (sliderValue - SLIDER_RANGE4_SLIDER_MIN) / (SLIDER_RANGE4_SLIDER_MAX - SLIDER_RANGE4_SLIDER_MIN) *
        (SLIDER_RANGE4_DISTANCE_MAX - SLIDER_RANGE4_DISTANCE_MIN);
    }
  };

  // 根据浏览器语言自动选择最合适的语言
  const detectBrowserLanguage = (): string => {
    const browserLang = navigator.language.toLowerCase();

    // 精确匹配
    if (browserLang === 'zh-cn' || browserLang === 'zh') return 'cn';
    if (browserLang === 'en' || browserLang.startsWith('en-')) return 'en';
    if (browserLang === 'it' || browserLang.startsWith('it-')) return 'it';
    if (browserLang === 'de' || browserLang.startsWith('de-')) return 'de';
    if (browserLang === 'es' || browserLang.startsWith('es-')) return 'es';
    if (browserLang === 'fr' || browserLang.startsWith('fr-')) return 'fr';
    if (browserLang === 'ja' || browserLang.startsWith('ja-')) return 'ja';

    // 默认返回英语
    return 'en';
  };

  // Parse share-URL params once on first render. If any are present, freeze
  // localStorage writes for this session so the share link does not pollute
  // the visitor's saved config.
  const urlConfig = React.useMemo(() => {
    const cfg = parseShareUrl(window.location.search);
    if (Object.keys(cfg).length > 0) {
      setFreezeStickyWrites(true);
    }
    return cfg;
  }, []);

  const [viewMode, setViewMode] = useStickyState("3d", "viewMode", urlConfig.viewMode);
  const [language, setLanguage] = useStickyState(detectBrowserLanguage(), "language", urlConfig.language);

  const [distanceToScreen, setDistanceToScreen] = useStickyState(70, "distanceToScreen", urlConfig.distanceToScreen);
  const [screenSize, setScreenSize] = useStickyState(32, "screenSize", urlConfig.screenSize);
  const [aspectRatioA, setAspectRatioA] = useStickyState(16, "aspectRatioA", urlConfig.aspectRatioA);
  const [aspectRatioB, setAspectRatioB] = useStickyState(9, "aspectRatioB", urlConfig.aspectRatioB);
  const [curvature, setCurvature] = useStickyState(0, "curvature", urlConfig.curvature)
  const [isTripleMonitor, setIsTripleMonitor] = useStickyState(true, "isTripleMonitor", urlConfig.isTripleMonitor)
  const [tripleMonitorAngle, setTripleMonitorAngle] = useStickyState(60, "tripleMonitorAngle", urlConfig.tripleMonitorAngle);
  const [monitorHeightOffset, setMonitorHeightOffset] = useStickyState(0, "monitorHeightOffset", urlConfig.monitorHeightOffset);
  const [applyMonitorTilt, setApplyMonitorTilt] = useStickyState(true, "applyMonitorTilt", urlConfig.applyMonitorTilt);
  const [showCustomAspectRatioInput, setShowCustomAspectRatioInput] = useState(false);
  const [showCustomCurvatureInput, setShowCustomCurvatureInput] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [gt7Mode, setGt7Mode] = useStickyState(false, "gt7Mode", urlConfig.gt7Mode);
  const [resolutionW, setResolutionW] = useStickyState(DEFAULT_RESOLUTION_W, "resolutionW", urlConfig.resolutionW);
  const [resolutionH, setResolutionH] = useStickyState(DEFAULT_RESOLUTION_H, "resolutionH", urlConfig.resolutionH);
  const [showCustomResolutionInput, setShowCustomResolutionInput] = useState(false);
  const [showPpdHint, setShowPpdHint] = useState(false);
  // null = 关闭；'manual' = 点 FAB 打开（跳顶部并锁滚动）；
  // 'auto' = 滚动触发（不跳转不锁滚动，往回滚会自己收起）
  const [settingsMode, setSettingsMode] = useState<null | "manual" | "auto">(null);
  const showSettings = settingsMode !== null;
  // 自动弹出的「上膛」标记：弹过一次或被手动关掉后落下，
  // 只有滚回触发线以上才会重新上膛，避免在底部反复弹出
  const autoOpenArmed = useRef(true);
  // 'side' = 表单并排在右；'drawer' = 左右分栏；'split' = 上下分栏
  const [layoutMode, setLayoutMode] = useState<"side" | "drawer" | "split">("side");
  const isOverlayLayout = layoutMode !== "side";
  // 分栏外壳生效中。分栏时 header 会挪进画布那一栏跟画布共用滚动区，
  // 免得固定在顶部白占本来就紧张的竖向空间。
  const isSplitShell = showSettings && isOverlayLayout;
  const [splitRatio, setSplitRatio] = useStickyState(DEFAULT_SPLIT_RATIO, "splitRatio");
  const bodyRef = useRef<HTMLDivElement>(null);
  // canvas 的实际 CSS 宽度，变化时需要按新的缩放比重算字号并重绘
  const [canvasCssWidth, setCanvasCssWidth] = useState(0);
  const [minPpdMode, setMinPpdMode] = useStickyState(false, "minPpdMode", urlConfig.minPpdMode);
  const [minPpd, setMinPpd] = useStickyState(DEFAULT_MIN_PPD, "minPpd", urlConfig.minPpd);

  // Keep saved /rig-designer monitor config in sync with FOV calculator edits (debounced 220 ms; skipped on shared URLs)
  useEffect(() => {
    if (Object.keys(urlConfig).length > 0) return;
    const timer = window.setTimeout(() => {
      syncFovMonitorToSavedRig({
        isTripleMonitor: Boolean(isTripleMonitor),
        screenSize: Number(screenSize) || 32,
        aspectRatioA: Number(aspectRatioA) || 16,
        aspectRatioB: Number(aspectRatioB) || 9,
        curvature: Number(curvature) || 0,
        tripleMonitorAngle: Number(tripleMonitorAngle) || 60,
        distanceToScreenCm: Number(distanceToScreen) || 70,
        heightOffsetCm: Number(monitorHeightOffset) || 0,
        applyTilt: Boolean(applyMonitorTilt),
      });
    }, 220);
    return () => window.clearTimeout(timer);
  }, [
    urlConfig,
    isTripleMonitor,
    screenSize,
    aspectRatioA,
    aspectRatioB,
    curvature,
    tripleMonitorAngle,
    distanceToScreen,
    monitorHeightOffset,
    applyMonitorTilt,
  ]);

  const [gameFovs, setGameFovs] = useState<Record<string, string | number>>(() => {
    const initialFovs: Record<string, string | number> = {
      vFov: 0,
      hFov: 0,
    };

    // 初始化所有游戏的 FOV 值
    Object.keys(GameList).forEach(gameKey => {
      initialFovs[gameKey] = "";
    });

    return initialFovs;
  });

  // Pure physical FOV & PPD calculation (independent of 2D/3D canvas rendering)
  const fovMetrics = React.useMemo(() => {
    const safeA = Math.max(Number(aspectRatioA) || 16, 0.1);
    const safeB = Math.max(Number(aspectRatioB) || 9, 0.1);
    const aspectRatio = safeA / safeB;
    const mon = getMonitor(screenSize, aspectRatio, curvature, 1);

    const headX = 0;
    const headY = 0;
    const sideMonX = headX - distanceToScreen;
    const topMonX = headX - distanceToScreen + mon.thickness;
    const monTY = headY - mon.w / 2;
    const monSY = headY - mon.h / 2;

    const recommendedTiltDeg =
      Math.atan2(monitorHeightOffset, Math.max(distanceToScreen, 1)) / DEGREES_TO_RADIANS;

    // Exact vertical FOV accounting for vertical height offset & whether the monitor is physically tilted
    let verticalAngleNum: number;
    if (monitorHeightOffset === 0) {
      verticalAngleNum = calcAngleNum(
        headX,
        headY,
        sideMonX,
        monSY,
        sideMonX,
        monSY + mon.h,
      );
    } else if (applyMonitorTilt) {
      // Tilted perpendicular to the eye-to-center line at effective distance sqrt(d^2 + dy^2)
      const effDist = Math.hypot(distanceToScreen, monitorHeightOffset);
      verticalAngleNum = (2 * Math.atan(mon.h / (2 * effDist))) / DEGREES_TO_RADIANS;
    } else {
      // Vertical monitor (0° tilt) shifted up/down by monitorHeightOffset
      const topAngle = Math.atan((monitorHeightOffset + mon.h / 2) / distanceToScreen);
      const botAngle = Math.atan((monitorHeightOffset - mon.h / 2) / distanceToScreen);
      verticalAngleNum = (topAngle - botAngle) / DEGREES_TO_RADIANS;
    }
    const horizontalSingleAngleNum = calcAngleNum(
      headX,
      headY,
      topMonX,
      monTY,
      topMonX,
      monTY + mon.w,
    );

    let horizontalTripleAngleNum = horizontalSingleAngleNum;
    if (isTripleMonitor) {
      const tripleSinX = mon.w * Math.sin(tripleMonitorAngle * DEGREES_TO_RADIANS);
      const tripleCosY = mon.w * Math.cos(tripleMonitorAngle * DEGREES_TO_RADIANS);
      horizontalTripleAngleNum = calcAngleNum(
        headX,
        headY,
        topMonX + tripleSinX,
        monTY - tripleCosY,
        topMonX + tripleSinX,
        monTY + mon.w + tripleCosY,
      );
    }

    const effDistanceForPpd = Math.hypot(distanceToScreen, monitorHeightOffset);
    const ppd = calcCenterPpd(screenSize, aspectRatio, resolutionW, effDistanceForPpd);
    return {
      verticalAngleNum,
      horizontalSingleAngleNum,
      horizontalTripleAngleNum,
      recommendedTiltDeg,
      ppd,
    };
  }, [
    distanceToScreen,
    screenSize,
    aspectRatioA,
    aspectRatioB,
    curvature,
    isTripleMonitor,
    tripleMonitorAngle,
    monitorHeightOffset,
    applyMonitorTilt,
    resolutionW,
  ]);

  // Keep game FOV table updated in both 2D and 3D modes
  useEffect(() => {
    const { verticalAngleNum, horizontalTripleAngleNum } = fovMetrics;
    const newGameFovs: Record<string, string | number> = {
      vFov: Math.round(verticalAngleNum),
      hFov: Math.round(horizontalTripleAngleNum),
    };

    Object.entries(GameList).forEach(([gameKey, gameInfo]) => {
      let fovValue: string | number = "";

      switch (gameInfo.type) {
        case "cmf1-16-18":
          fovValue = (Math.min(Math.max((horizontalTripleAngleNum - CMF1_BASE_ANGLE) / 2 * CMF1_16_18_SCALE, CMF1_16_18_MIN), CMF1_16_18_MAX)).toFixed(gameInfo.digits);
          break;
        case "cmf1-19-20":
          fovValue = (Math.min(Math.max((horizontalTripleAngleNum - CMF1_BASE_ANGLE) / 2 * CMF1_19_20_SCALE, CMF1_19_20_MIN), CMF1_19_20_MAX)).toFixed(gameInfo.digits);
          break;
        case "cmf1-21":
          fovValue = (Math.min(Math.max((horizontalTripleAngleNum - CMF1_BASE_ANGLE) / 2 * CMF1_21_SCALE, CMF1_21_MIN), CMF1_21_MAX)).toFixed(gameInfo.digits);
          break;
        case "hfov-rad":
          fovValue = (verticalAngleNum * DEGREES_TO_RADIANS).toFixed(gameInfo.digits);
          break;
        case "hfov-deg":
          fovValue = horizontalTripleAngleNum.toFixed(gameInfo.digits);
          break;
        case "vfov-deg":
          fovValue = verticalAngleNum.toFixed(gameInfo.digits);
          break;
        case "vfov-degx2":
          fovValue = (verticalAngleNum * 2).toFixed(gameInfo.digits);
          break;
        case "vfov-gtr2":
          fovValue = Math.max(Math.min(GTR2_MAX, (verticalAngleNum / GTR2_VFOV_DIVISOR)), GTR2_MIN).toFixed(gameInfo.digits);
          break;
        case "vfov-race07":
          fovValue = Math.max(Math.min(RACE07_MAX, (verticalAngleNum / RACE07_VFOV_DIVISOR)), RACE07_MIN).toFixed(gameInfo.digits);
          break;
        case "vfov-dirtrally":
          fovValue = Math.ceil((Math.min(DIRT_RALLY_MAX_VFOV, Math.max(DIRT_RALLY_MIN_VFOV, verticalAngleNum)) - DIRT_RALLY_MIN_VFOV) / DIRT_RALLY_STEP);
          break;
      }

      newGameFovs[gameKey] = fovValue;
    });

    setGameFovs(newGameFovs);
  }, [fovMetrics]);

  useEffect(() => {
    i18n.changeLanguage(language)
  }, [language]);

  const normalizedViewMode: '3d' | '2d' = viewMode === '2d' ? '2d' : '3d';

  const getShareConfig = () => ({
    distanceToScreen,
    screenSize,
    aspectRatioA,
    aspectRatioB,
    curvature,
    isTripleMonitor,
    tripleMonitorAngle,
    gt7Mode,
    language,
    resolutionW,
    resolutionH,
    minPpdMode,
    minPpd,
    monitorHeightOffset,
    applyMonitorTilt,
    viewMode: normalizedViewMode,
  });

  // Keep the URL query string in sync with the current config so the address
  // bar is always a shareable link. Uses replaceState (no history entries).
  // Debounced 200ms — browsers throttle replaceState, and calling it every
  // slider tick noticeably stutters the drag interaction.
  useEffect(() => {
    const timer = setTimeout(() => {
      syncQueryToConfig(getShareConfig());
    }, 200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    distanceToScreen,
    screenSize,
    aspectRatioA,
    aspectRatioB,
    curvature,
    isTripleMonitor,
    tripleMonitorAngle,
    gt7Mode,
    language,
    resolutionW,
    resolutionH,
    minPpdMode,
    minPpd,
    monitorHeightOffset,
    applyMonitorTilt,
    normalizedViewMode,
  ]);

  useEffect(() => {
  }, [])

  // 当前画面比例下的常用分辨率档位；比例是自定义的就只剩「自定义」一个选项
  const resolutionPresets = RESOLUTION_PRESETS[`${aspectRatioA}:${aspectRatioB}`] ?? [];

  // 换画面比例、或屏幕尺寸跨过电视门槛时，把分辨率切到新的推荐档位。
  // 其余情况（比如只是微调尺寸滑块）不动，免得打断用户的手动选择。
  const resolutionSyncCtx = useRef({
    aspectRatio: `${aspectRatioA}:${aspectRatioB}`,
    isTvSize: screenSize >= TV_SCREEN_SIZE,
    isFirstRender: true,
  });
  useEffect(() => {
    const aspectRatioKey = `${aspectRatioA}:${aspectRatioB}`;
    const isTvSize = screenSize >= TV_SCREEN_SIZE;
    const prev = resolutionSyncCtx.current;
    resolutionSyncCtx.current = { aspectRatio: aspectRatioKey, isTvSize, isFirstRender: false };

    // 首次渲染跳过，否则会把分享链接 / localStorage 里带来的分辨率覆盖掉
    if (prev.isFirstRender) return;
    if (aspectRatioKey === prev.aspectRatio && isTvSize === prev.isTvSize) return;

    const recommended = getRecommendedResolution(resolutionPresets, screenSize);
    if (!recommended || recommended === `${resolutionW}x${resolutionH}`) return;
    const [w, h] = recommended.split("x").map(Number);
    setResolutionW(w);
    setResolutionH(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aspectRatioA, aspectRatioB, screenSize]);

  // 最低PPD模式下 distanceToScreen 的下限
  const minPpdDistance = minPpdMode
    ? calcMinDistanceForPpd(screenSize, aspectRatioA / aspectRatioB, resolutionW, minPpd)
    : MIN_DISTANCE_TO_SCREEN;
  const effectiveMinDistance = minPpdMode ? Math.ceil(minPpdDistance) : MIN_DISTANCE_TO_SCREEN;

  // 最低PPD模式：屏幕尺寸 / 比例 / 分辨率变化后距离若低于下限，自动拉回范围内
  useEffect(() => {
    if (!minPpdMode) return;
    if (distanceToScreen >= effectiveMinDistance) return;
    setDistanceToScreen(effectiveMinDistance);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [minPpdMode, minPpd, screenSize, aspectRatioA, aspectRatioB, resolutionW, distanceToScreen]);

  // 当锁定 vFOV 时，自动调整 distanceToScreen
  // GT7 车内视角模式：自动调整 distanceToScreen 以达到固定垂直FOV
  useEffect(() => {
    if (!gt7Mode) return;

    const aspectRatio = aspectRatioA / aspectRatioB;
    const monitorInfo = getMonitor(screenSize, aspectRatio, curvature);

    // 使用二分查找来找到合适的距离
    let minDistance = MIN_DISTANCE_TO_SCREEN;
    let maxDistance = MAX_DISTANCE_TO_SCREEN;
    let bestDistance = distanceToScreen;
    let minDiff = Infinity;

    for (let i = 0; i < GT7_BINARY_SEARCH_ITERATIONS; i++) {
      const testDistance = (minDistance + maxDistance) / 2;
      const displayPos = calculateDisplayXYPos(testDistance, monitorInfo, tripleMonitorAngle);
      const verticalAngleNum = calcAngleNum(
        headPositions.x + xOffset,
        headPositions.sy,
        displayPos.sideMonX,
        displayPos.monSY,
        displayPos.sideMonX,
        displayPos.monSY + monitorInfo.h
      );

      const diff = Math.abs(verticalAngleNum - GT7_TARGET_VFOV);
      if (diff < minDiff) {
        minDiff = diff;
        bestDistance = testDistance;
      }

      if (verticalAngleNum > GT7_TARGET_VFOV) {
        minDistance = testDistance;
      } else {
        maxDistance = testDistance;
      }

      if (diff < GT7_FOV_TOLERANCE) break;
    }

    if (Math.abs(bestDistance - distanceToScreen) > GT7_DISTANCE_UPDATE_THRESHOLD) {
      setDistanceToScreen(Math.round(bestDistance));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gt7Mode, screenSize, aspectRatioA, aspectRatioB, curvature, tripleMonitorAngle])

  useEffect(() => {
    if (viewMode !== '2d') return;
    const drawCanvas = async () => {
      const canvasEl = canvas.current;
      const ctx = canvasEl?.getContext("2d");
      if (!canvasEl || !ctx) {
        return;
      }

      // 画布所在栏的宽度。量的是 .body 而不是画布自己：.display 的宽度在并排布局下
      // 是被内容撑出来的，而内容的固有宽度正是画布位图的宽度，拿 canvas.clientWidth
      // 判断会自锁 —— 量到一次偏窄就裁到 440，固有宽度随之变 440，永远退不回 600。
      // .body 是 width:100%，宽度确定，不受位图影响。
      const bodyWidth = bodyRef.current?.clientWidth || window.innerWidth;
      const paneWidth = isSplitShell && layoutMode === "drawer"
        ? bodyWidth - SETTINGS_DRAWER_WIDTH   // 左右分栏，右边被设置栏占掉
        : bodyWidth;                          // 上下分栏或面板收起时画布独占整行

      // 栏比整幅位图还窄才值得裁：裁掉右侧车尾，核心区域相应放大。
      // 上下不裁，世界坐标不变，所以画在 x > bitmapWidth 的内容自然落在画布外，
      // 不需要任何平移。并排布局下画布栏恒为 600，直接排除，不参与测量。
      const shouldCropCanvas = layoutMode !== "side" && paneWidth < CANVAS_WIDTH;
      const bitmapWidth = shouldCropCanvas ? MOBILE_CANVAS_WIDTH : CANVAS_WIDTH;
      if (canvasEl.width !== bitmapWidth) {
        canvasEl.width = bitmapWidth;
      }
      // 画布被 CSS 缩到多小，字就放大多少倍补回来
      fontScale = Math.max(1, bitmapWidth / (canvasEl.clientWidth || bitmapWidth));

      ctx.clearRect(0, 0, bitmapWidth, CANVAS_HEIGHT)

      // 第一步:使用默认缩放(1.0)计算显示器位置和边界
      const aspectRatio = aspectRatioA / aspectRatioB;

      // 使用常量定义的原始图片尺寸和固定的归一化比例
      // 注意：不能使用全局变量，因为它们会在绘制过程中被修改
      const tempCarScale = ORIGINAL_TOP_IMAGE_WIDTH / CAR_LENGTH;
      const tempMonitorInfo = getMonitor(screenSize, aspectRatio, curvature, tempCarScale);

      // 使用固定的归一化比例计算临时head位置
      const tempHeadX = ORIGINAL_TOP_IMAGE_WIDTH * HEAD_NORM_X;
      const tempHeadTY = ORIGINAL_TOP_IMAGE_HEIGHT * HEAD_NORM_TOP_Y;
      const tempHeadSY = ORIGINAL_TOP_IMAGE_HEIGHT + 0 + ORIGINAL_SIDE_IMAGE_HEIGHT * HEAD_NORM_SIDE_Y;

      const tempTopMonX = tempHeadX - distanceToScreen * tempCarScale + tempMonitorInfo.thickness;
      const tempSideMonX = tempHeadX - distanceToScreen * tempCarScale;
      const tempMonTY = tempHeadTY - tempMonitorInfo.w / 2;
      const tempMonSY = tempHeadSY - monitorHeightOffset * tempCarScale - tempMonitorInfo.h / 2;

      const tempDisplayPos = {
        headX: tempHeadX,
        headTY: tempHeadTY,
        headSY: tempHeadSY,
        topMonX: tempTopMonX,
        sideMonX: tempSideMonX,
        monTY: tempMonTY,
        monSY: tempMonSY,
        monLeftY: tempHeadTY + tempMonitorInfo.w / 2,
        monRightY: tempHeadTY - tempMonitorInfo.w / 2,
        tripleAngle: tripleMonitorAngle,
      };

      // 计算需要的统一缩放比例（只有超出安全区域时才缩放）
      const scale = calculateRequiredScale(
        tempDisplayPos,
        tempMonitorInfo,
        isTripleMonitor,
        tripleMonitorAngle,
        distanceToScreen
      );

      console.log('Calculated scale:', scale);

      // 第二步:使用计算出的缩放比例重新绘制
      await loadImage(ctx, scale)
      drawHeads(ctx)

      const monitorInfo = getMonitor(screenSize, aspectRatio, curvature)
      const displayPos = calculateDisplayXYPos(distanceToScreen, monitorInfo, tripleMonitorAngle, monitorHeightOffset);
      const verticalAngleNum = fovMetrics.verticalAngleNum;
      const horizontalSingleAngleNum = calcAngleNum(
        headPositions.x + xOffset,
        headPositions.ty,
        displayPos.topMonX,
        displayPos.monTY,
        displayPos.topMonX,
        displayPos.monTY + monitorInfo.w
      )
      let horizontalTripleAngleNum = 0;
      let totalWidth = monitorInfo.w;
      if (isTripleMonitor) {
        const tripleSinX = monitorInfo.w * Math.sin(tripleMonitorAngle * DEGREES_TO_RADIANS)
        const tripleCosY = monitorInfo.w * Math.cos(tripleMonitorAngle * DEGREES_TO_RADIANS)
        horizontalTripleAngleNum = calcAngleNum(
          headPositions.x + xOffset,
          headPositions.ty,
          displayPos.topMonX + tripleSinX,
          displayPos.monTY - tripleCosY,
          displayPos.topMonX + tripleSinX,
          displayPos.monTY + monitorInfo.w + tripleCosY,
        )
        totalWidth = monitorInfo.w + 2 * monitorInfo.w * Math.cos(tripleMonitorAngle * DEGREES_TO_RADIANS)
      } else {
        horizontalTripleAngleNum = horizontalSingleAngleNum;
      }


      drawMonitors(
        ctx,
        curvature,
        isTripleMonitor,
        monitorInfo,
        displayPos,
        Math.round(verticalAngleNum),
        Math.round(horizontalSingleAngleNum),
        Math.round(horizontalTripleAngleNum),
        totalWidth,
        distanceToScreen,
        monitorHeightOffset,
        applyMonitorTilt,
      )

      drawSpecText(
        ctx,
        screenSize,
        isTripleMonitor,
        tripleMonitorAngle,
        aspectRatioA,
        aspectRatioB,
        curvature,
        headPositions.sy,
        fovMetrics.ppd,
        monitorHeightOffset,
        fovMetrics.recommendedTiltDeg,
      )

      drawWatermark(ctx, bitmapWidth)
    }

    drawCanvas();

  }, [
    viewMode,
    distanceToScreen,
    screenSize,
    aspectRatioA,
    aspectRatioB,
    curvature,
    isTripleMonitor,
    tripleMonitorAngle,
    monitorHeightOffset,
    applyMonitorTilt,
    fovMetrics,
    resolutionW,
    language,
    canvasCssWidth,
    layoutMode,
    isSplitShell,
  ])

  // 跟踪两个断点，与 Home.module.css 用同一组阈值
  useEffect(() => {
    const watch = (maxWidth: number, apply: (matches: boolean) => void) => {
      const query = window.matchMedia(`(max-width: ${maxWidth}px)`);
      const sync = () => apply(query.matches);
      sync();
      query.addEventListener("change", sync);
      return () => query.removeEventListener("change", sync);
    };
    const stopSideWatch = watch(SIDE_BY_SIDE_MIN_WIDTH - 1, (belowSideBySide) => {
      setLayoutMode(belowSideBySide ? (window.innerWidth <= SPLIT_LAYOUT_MAX_WIDTH ? "split" : "drawer") : "side");
    });
    const stopSplitWatch = watch(SPLIT_LAYOUT_MAX_WIDTH, () => {
      setLayoutMode(
        window.innerWidth >= SIDE_BY_SIDE_MIN_WIDTH
          ? "side"
          : window.innerWidth <= SPLIT_LAYOUT_MAX_WIDTH
            ? "split"
            : "drawer",
      );
    });
    return () => {
      stopSideWatch();
      stopSplitWatch();
    };
  }, []);

  // 画布显示宽度变化（旋转屏幕、缩放窗口）时重绘，让字号跟着调整
  useEffect(() => {
    if (viewMode !== '2d') return;
    const canvasEl = canvas.current;
    if (!canvasEl) return;
    const observer = new ResizeObserver(() => setCanvasCssWidth(canvasEl.clientWidth));
    observer.observe(canvasEl);
    return () => observer.disconnect();
  }, [viewMode]);

  // 拖动分割线：拖的过程中直接改 CSS 变量，不走 React 重渲染（一秒 60 次太浪费），
  // 松手时才把最终比例写回 state 持久化。
  const handleSplitPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const body = bodyRef.current;
    if (!body) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);

    let latestRatio = splitRatio;
    const onMove = (moveEvent: PointerEvent) => {
      const rect = body.getBoundingClientRect();
      if (rect.height === 0) return;
      const raw = (moveEvent.clientY - rect.top) / rect.height;
      latestRatio = Math.min(Math.max(raw, MIN_SPLIT_RATIO), MAX_SPLIT_RATIO);
      body.style.setProperty("--split-ratio", `${latestRatio}`);
    };
    const onUp = () => {
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onUp);
      handle.removeEventListener("pointercancel", onUp);
      setSplitRatio(latestRatio);
    };
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onUp);
    handle.addEventListener("pointercancel", onUp);
  };

  const closeSettings = () => {
    // 手动关闭后落膛，否则停在底部时一关就立刻又被自动弹出来
    autoOpenArmed.current = false;
    setSettingsMode(null);
  };

  // 分栏模式下整页变成固定高度的两栏外壳，页面本身不再滚动，
  // 所以要记住进入前的滚动位置，关闭时还原，免得每次关掉都被弹回顶部。
  const scrollBeforeSplit = useRef(0);
  useEffect(() => {
    if (!showSettings || !isOverlayLayout) return;
    scrollBeforeSplit.current = window.scrollY;
    return () => {
      window.scrollTo(0, scrollBeforeSplit.current);
    };
  }, [showSettings, isOverlayLayout]);

  useEffect(() => {
    if (!showSettings) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeSettings();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showSettings]);

  // 宽到能并排显示表单时，overlay 不该继续挂着
  useEffect(() => {
    if (!isOverlayLayout) setSettingsMode(null);
  }, [isOverlayLayout]);

  // 滚过画布、或滚到页面底部时自动弹出设置面板
  useEffect(() => {
    if (!isOverlayLayout) return;

    let frame = 0;
    const evaluate = () => {
      frame = 0;
      const doc = document.documentElement;
      const canvasBottom = previewContainerRef.current?.getBoundingClientRect().bottom ?? Infinity;
      // 画布完全滚出视野 = 到了宽屏上本该放选项的位置
      const scrolledPastCanvas = canvasBottom <= 0;
      const atPageBottom =
        window.scrollY + window.innerHeight >= doc.scrollHeight - AUTO_OPEN_BOTTOM_SLACK;

      if (!scrolledPastCanvas && !atPageBottom) {
        // 回到触发线以上：重新上膛，并收起之前自动弹出的面板
        autoOpenArmed.current = true;
        setSettingsMode((mode) => (mode === "auto" ? null : mode));
        return;
      }

      if (!autoOpenArmed.current) return;
      // 页面短到几乎没得滚时，「在底部」恒成立，弹出来就关不掉了
      if (doc.scrollHeight - window.innerHeight < AUTO_OPEN_MIN_SCROLLABLE) return;

      setSettingsMode((mode) => {
        if (mode !== null) return mode;
        autoOpenArmed.current = false;
        return "auto";
      });
    };

    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(evaluate);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [isOverlayLayout]);

  const handleExportCanvasAsImage = () => {
    let dataURL: string | null = null;
    if (viewMode === '3d') {
      dataURL = fov3dRef.current?.exportImage() ?? null;
    } else {
      const canvasEl = document.getElementById('fov-preview') as HTMLCanvasElement | null;
      dataURL = canvasEl ? canvasEl.toDataURL('image/jpeg') : null;
    }
    if (!dataURL) return;
    const a = document.createElement('a');
    a.href = dataURL;
    a.download = `fov-preview-${viewMode}-${screenSize}${isTripleMonitor ? "x3" : ""}-${tripleMonitorAngle}.jpeg`;
    a.click();
  }

  const handleShare = async () => {
    syncQueryToConfig(getShareConfig());
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      Toast.show({ content: t("shareLinkCopied"), position: 'top' });
    } catch (e) {
      // Clipboard API failed (insecure context, permission denied, etc.).
      // Fall back to prompt so the user can still copy manually.
      window.prompt(t("shareLinkCopied"), url);
    }
  }

  // 过滤游戏列表
  const filteredGames = Object.entries(GameList).filter(([_, gameInfo]) => {
    if (!searchText) return true;
    const searchLower = searchText.toLowerCase();
    return (
      gameInfo.en.replace(/ /g, "").toLowerCase().includes(searchLower) ||
      gameInfo.cn.replace(/ /g, "").toLowerCase().includes(searchLower)
    );
  });

  const header = (
        <div className={styles.header}>
      <div className={styles.headerLanguage}>
        <Selector
          columns={4}
          options={
            [
              { value: "en", label: "English" },
              { value: "cn", label: "中文" },
              { value: "it", label: "Italiano" },
              { value: "de", label: "Deutsch" },
              { value: "es", label: "Español" },
              { value: "fr", label: "Français" },
              { value: "ja", label: "日本語" },
            ]
          }
          defaultValue={[language]}
          onChange={(e) => { setLanguage(e[0]) }}
        />
      </div>

      <div className={styles.headerActions}>
        {/* Plain anchor, not next/link: next/link would prefetch the guide route's
            chunks from the calculator page. A bare <a> keeps the two independent.
            Wearing antd-mobile's own global button classes so it matches the two
            real Buttons beside it exactly, at no extra CSS cost. */}
        <Link
          href="/rig-designer"
          prefetch={false}
          className={`adm-button adm-button-primary adm-button-fill-outline ${styles.guidesLink}`}
        >
          {t("rigDesigner")}
        </Link>
        <a
          className={`adm-button adm-button-primary adm-button-fill-outline ${styles.guidesLink}`}
          href={language === 'cn' ? '/zh/guide' : '/guide'}
        >
          {t("guides")}
        </a>
        <Button onClick={handleShare} color='primary' fill='outline'>{t("share")}</Button>
        <Button onClick={handleExportCanvasAsImage} color='primary' fill='outline'>{t("export_canvas")}</Button>
      </div>
    </div>
  );

  return (
    <div className={`${styles.container}${isSplitShell ? ` ${styles.containerSplit}` : ''}`}>
      <Head>
        <title>FOV Calculator - Sim Racing Field of View Calculator for Single & Triple Monitor Setup</title>
        <meta name="description" content="Free FOV calculator for sim racing cockpits. Calculate optimal field of view for single monitor, triple monitor, curved & flat screens. Supports iRacing, Assetto Corsa, ACC, F1, and 50+ racing games." />
        <meta name="keywords" content="FOV calculator, field of view calculator, sim racing FOV, triple monitor FOV, curved monitor FOV, iRacing FOV, Assetto Corsa FOV, ACC FOV, racing simulator FOV, cockpit FOV, display FOV" />
        <meta name="author" content="nicholasxuu" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <link rel="icon" href="/favicon.ico" />
        <link rel="canonical" href="https://fovcalc.xusf.xyz/" />

        {/* Open Graph / Facebook */}
        <meta property="og:type" content="website" />
        <meta property="og:url" content="https://fovcalc.xusf.xyz/" />
        <meta property="og:site_name" content="FOV Calculator" />
        <meta property="og:title" content="FOV Calculator - Sim Racing Field of View Calculator" />
        <meta property="og:description" content="Free FOV calculator for sim racing cockpits. Calculate optimal field of view for single monitor, triple monitor, curved & flat screens. Supports 50+ racing games." />
        <meta property="og:image" content="https://fovcalc.xusf.xyz/assets/images/brz_top.jpg" />
        <meta property="og:image:alt" content="Sim racing cockpit FOV calculator showing top and side view of a car with monitor placement visualization" />
        <meta property="og:locale" content={language === 'cn' ? 'zh_CN' : language === 'ja' ? 'ja_JP' : language === 'de' ? 'de_DE' : language === 'es' ? 'es_ES' : language === 'fr' ? 'fr_FR' : language === 'it' ? 'it_IT' : 'en_US'} />

        {/* Twitter */}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:url" content="https://fovcalc.xusf.xyz/" />
        <meta name="twitter:title" content="FOV Calculator - Sim Racing Field of View Calculator" />
        <meta name="twitter:description" content="Free FOV calculator for sim racing cockpits. Calculate optimal field of view for single monitor, triple monitor, curved & flat screens." />
        <meta name="twitter:image" content="https://fovcalc.xusf.xyz/assets/images/brz_top.jpg" />

        {/* Additional SEO tags */}
        <meta name="robots" content="index, follow" />
        <meta name="googlebot" content="index, follow" />
        <meta name="language" content={language === 'cn' ? 'Chinese' : language === 'ja' ? 'Japanese' : language === 'de' ? 'German' : language === 'es' ? 'Spanish' : language === 'fr' ? 'French' : language === 'it' ? 'Italian' : 'English'} />
        <meta httpEquiv="Content-Language" content={language === 'cn' ? 'zh-CN' : language === 'ja' ? 'ja' : language === 'de' ? 'de' : language === 'es' ? 'es' : language === 'fr' ? 'fr' : language === 'it' ? 'it' : 'en'} />

        {/* Hreflang alternate links */}
        <link rel="alternate" hrefLang="x-default" href="https://fovcalc.xusf.xyz/" />
        <link rel="alternate" hrefLang="en" href="https://fovcalc.xusf.xyz/?lang=en" />
        <link rel="alternate" hrefLang="zh-CN" href="https://fovcalc.xusf.xyz/?lang=cn" />
        <link rel="alternate" hrefLang="it" href="https://fovcalc.xusf.xyz/?lang=it" />
        <link rel="alternate" hrefLang="de" href="https://fovcalc.xusf.xyz/?lang=de" />
        <link rel="alternate" hrefLang="es" href="https://fovcalc.xusf.xyz/?lang=es" />
        <link rel="alternate" hrefLang="fr" href="https://fovcalc.xusf.xyz/?lang=fr" />
        <link rel="alternate" hrefLang="ja" href="https://fovcalc.xusf.xyz/?lang=ja" />

        {/* JSON-LD Structured Data */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "WebApplication",
              "name": "FOV Calculator",
              "applicationCategory": "UtilityApplication",
              "operatingSystem": "Any",
              "offers": {
                "@type": "Offer",
                "price": "0",
                "priceCurrency": "USD"
              },
              "description": "Free field of view calculator for sim racing cockpits. Supports single monitor, triple monitor, curved and flat screens. Calculate optimal FOV for iRacing, Assetto Corsa, ACC, F1, and 50+ racing games.",
              "url": "https://fovcalc.xusf.xyz/",
              "author": {
                "@type": "Person",
                "name": "nicholasxuu",
                "url": "https://github.com/nicholasxuu/"
              },
              "screenshot": "https://fovcalc.xusf.xyz/assets/images/brz_top.jpg",
              "featureList": [
                "Single Monitor FOV Calculation",
                "Triple Monitor FOV Calculation",
                "Curved Monitor Support",
                "Flat Monitor Support",
                "50+ Racing Games Support",
                "Visual FOV Preview",
                "Multiple Aspect Ratios",
                "Custom Screen Configurations",
                "Export Results as Image",
                "Multi-language Support (English, Chinese, Italian, German, Spanish, French, Japanese)"
              ],
              "keywords": "FOV calculator, field of view, sim racing, triple monitor, curved monitor, iRacing, Assetto Corsa, ACC, racing simulator"
            })
          }}
        />

        {/* FAQ Structured Data */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "FAQPage",
              "mainEntity": [
                {
                  "@type": "Question",
                  "name": "What is the correct FOV for sim racing?",
                  "acceptedAnswer": {
                    "@type": "Answer",
                    "text": "The correct FOV depends on your screen size, screen distance, and monitor configuration. Mathematically correct FOV is calculated using: FOV = 2 × arctan(screen_width / (2 × eye_distance)). This tool calculates the exact value for your setup automatically."
                  }
                },
                {
                  "@type": "Question",
                  "name": "How do I calculate FOV for triple monitors in sim racing?",
                  "acceptedAnswer": {
                    "@type": "Answer",
                    "text": "For triple monitors, you need to set the angle between your side monitors and the center monitor. Enter your screen size, distance to screen, aspect ratio, and the angle of your side monitors in the calculator. The tool will compute the correct horizontal and vertical FOV values for your game."
                  }
                },
                {
                  "@type": "Question",
                  "name": "What is the difference between horizontal FOV and vertical FOV?",
                  "acceptedAnswer": {
                    "@type": "Answer",
                    "text": "Horizontal FOV (HFOV) is the angle of your field of view from left to right, while vertical FOV (VFOV) is the angle from top to bottom. Most racing games accept one or the other — some like iRacing use VFOV, others use HFOV. This calculator provides both values for any screen configuration."
                  }
                },
                {
                  "@type": "Question",
                  "name": "Does the distance to my screen affect FOV settings?",
                  "acceptedAnswer": {
                    "@type": "Answer",
                    "text": "Yes, distance to screen is one of the most important factors. The further you sit from your screen, the smaller your FOV should be to maintain correct perspective. Moving your seat closer requires a higher FOV value. Use this calculator and adjust the distance slider to find the optimal FOV for your seat position."
                  }
                },
                {
                  "@type": "Question",
                  "name": "Which racing games does this FOV calculator support?",
                  "acceptedAnswer": {
                    "@type": "Answer",
                    "text": "This FOV calculator supports 50+ sim racing games including iRacing, Assetto Corsa, Assetto Corsa Competizione (ACC), Gran Turismo 7 (GT7), F1 series, rFactor 2, Automobilista 2, and many more. It includes a special GT7 Cockpit View mode that accounts for GT7's fixed 55° vertical FOV."
                  }
                }
              ]
            })
          }}
        />
      </Head>

      <GoogleAnalytics gaId="G-GN8YEE6FBQ" />

      <main className={styles.main}>
        {!isSplitShell && header}

        <div
          ref={bodyRef}
          className={`${styles.body}${viewMode === '3d' ? ` ${styles.body3d}` : ''}${isSplitShell ? ` ${styles.bodySplit}` : ''}${layoutMode === 'split' ? ` ${styles.bodySplitVertical}` : ''}`}
          style={{ ['--split-ratio' as any]: splitRatio }}
        >
          <div className={`${styles.display}${viewMode === '3d' ? ` ${styles.display3d}` : ''}`}>
            {isSplitShell && header}
            <div ref={previewContainerRef} className={`${styles.previewContainer}${viewMode === '3d' ? ` ${styles.previewContainer3d}` : ''}`}>
              <div className={styles.viewModeSwitch} role="tablist" aria-label="View Mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === '3d'}
                  className={`${styles.viewModeBtn}${viewMode === '3d' ? ` ${styles.viewModeBtnActive}` : ''}`}
                  onClick={() => setViewMode('3d')}
                >
                  {t("view3d")}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === '2d'}
                  className={`${styles.viewModeBtn}${viewMode === '2d' ? ` ${styles.viewModeBtnActive}` : ''}`}
                  onClick={() => setViewMode('2d')}
                >
                  {t("view2d")}
                </button>
              </div>
              {viewMode === '3d' ? (
                <Fov3DCanvas
                  ref={fov3dRef}
                  forceLandscapeAspect={isSplitShell}
                  params={{
                    distanceToScreen,
                    screenSize,
                    aspectRatioA: Number(aspectRatioA) || 16,
                    aspectRatioB: Number(aspectRatioB) || 9,
                    curvature,
                    isTripleMonitor,
                    tripleMonitorAngle,
                    monitorHeightOffset,
                    applyMonitorTilt,
                    recommendedTiltDeg: fovMetrics.recommendedTiltDeg,
                    resolutionW,
                    resolutionH,
                    vFovDeg: fovMetrics.verticalAngleNum,
                    hFovDeg: fovMetrics.horizontalTripleAngleNum,
                    singleHFovDeg: fovMetrics.horizontalSingleAngleNum,
                    ppd: fovMetrics.ppd,
                  }}
                />
              ) : (
                <canvas id="fov-preview" className={styles.canvas} ref={canvas} width={CANVAS_WIDTH} height={CANVAS_HEIGHT}></canvas>
              )}
            </div>
            <div className={`${styles.gameFovData}${viewMode === '3d' ? ` ${styles.gameFovData3d}` : ''}`}>
              {t("horizontalFov")} {gameFovs.hFov}°<br />
              {t("verticalFov")} {gameFovs.vFov}°<br />
              {monitorHeightOffset !== 0 && (
                <>
                  {t("recommendedTilt")}: {fovMetrics.recommendedTiltDeg > 0 ? '+' : ''}{fovMetrics.recommendedTiltDeg.toFixed(1)}°<br />
                </>
              )}
              <div style={{ marginTop: '0px', width: '100%', }}>
                <Input
                  placeholder={t("search_games")}
                  clearable
                  value={searchText}
                  onChange={setSearchText}
                  style={{ marginBottom: '0px', marginLeft: '0px', fontSize: '12px' }}
                />
                <div style={{
                  maxHeight: '100px',
                  overflowY: 'auto',
                  border: '1px solid #eee',
                  borderRadius: '4px',
                  padding: '0px'
                }}>
                  {filteredGames.map(([gameKey, gameInfo]) => (
                    <div key={gameKey} style={{
                      padding: '4px 0',
                      borderBottom: '1px solid #eee',
                      display: 'flex',
                      justifyContent: 'flex-start',
                      alignItems: 'center',
                    }}>
                      <span>{t(`game_${gameKey}`)}</span>
                      <span style={{ marginLeft: '8px' }}>{gameFovs[gameKey]}{gameInfo.unit}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>


          {showSettings && layoutMode === 'split' && (
            <div
              className={styles.splitHandle}
              role="separator"
              aria-orientation="horizontal"
              aria-label={t("settings")}
              onPointerDown={handleSplitPointerDown}
            />
          )}

          <div className={`${styles.settingsPanel}${showSettings ? ` ${styles.settingsPanelOpen}` : ''}`}>
          <Form
            className={styles.mainform}
            name="basic"
          >
            <Form.Item>
              <Selector
                columns={2}
                options={
                  [
                    { value: "0", label: t("singleMonitor") },
                    { value: "1", label: t("tripleMonitor") },
                  ]
                }
                value={[isTripleMonitor ? "1" : "0"]}
                onChange={(e: ("" | "0" | "1")[]) => { setIsTripleMonitor(e[0] === "1") }}
              />
            </Form.Item>

            <Form.Item
              label={
                <span style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap' }}>
                  <span>{`${t("tripleMonitorAngle")}: ${tripleMonitorAngle}°`}</span>
                  {(() => {
                    const optimalRaw = fovMetrics.horizontalSingleAngleNum;
                    const optimalClamped = Math.min(
                      MAX_TRIPLE_MONITOR_ANGLE,
                      Math.max(MIN_TRIPLE_MONITOR_ANGLE, Math.round(optimalRaw)),
                    );
                    const isAtOptimal = isTripleMonitor && tripleMonitorAngle === optimalClamped;
                    return (
                      <button
                        type="button"
                        disabled={!isTripleMonitor}
                        className={`${styles.optimalAngleBtn}${isAtOptimal ? ` ${styles.optimalAngleBtnActive}` : ''}`}
                        onClick={() => setTripleMonitorAngle(optimalClamped)}
                        title={`${t("optimalTripleAngle")}: ${optimalRaw.toFixed(1)}°`}
                      >
                        ● {t("optimalTripleAngle")} {Math.round(optimalRaw)}°
                      </button>
                    );
                  })()}
                </span>
              }
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Button
                  disabled={!isTripleMonitor || tripleMonitorAngle <= MIN_TRIPLE_MONITOR_ANGLE}
                  size="small"
                  fill="outline"
                  onClick={() => setTripleMonitorAngle(Math.max(MIN_TRIPLE_MONITOR_ANGLE, tripleMonitorAngle - 1))}
                >
                  -
                </Button>
                <div className={styles.sliderWithMarker}>
                  <Slider
                    disabled={!isTripleMonitor}
                    value={tripleMonitorAngle}
                    min={MIN_TRIPLE_MONITOR_ANGLE}
                    max={MAX_TRIPLE_MONITOR_ANGLE}
                    popover
                    onChange={(e) => setTripleMonitorAngle(e as number)}
                  />
                  {(() => {
                    const optimalRaw = fovMetrics.horizontalSingleAngleNum;
                    const optimalClamped = Math.min(
                      MAX_TRIPLE_MONITOR_ANGLE,
                      Math.max(MIN_TRIPLE_MONITOR_ANGLE, optimalRaw),
                    );
                    const pct =
                      ((optimalClamped - MIN_TRIPLE_MONITOR_ANGLE) /
                        (MAX_TRIPLE_MONITOR_ANGLE - MIN_TRIPLE_MONITOR_ANGLE)) *
                      100;
                    return (
                      <div className={styles.sliderMarkerTrack}>
                        <button
                          type="button"
                          disabled={!isTripleMonitor}
                          aria-label={`${t("optimalTripleAngle")}: ${Math.round(optimalRaw)}°`}
                          title={`${t("optimalTripleAngle")}: ${optimalRaw.toFixed(1)}°`}
                          className={`${styles.sliderOptimalDot}${!isTripleMonitor ? ` ${styles.sliderOptimalDotDisabled}` : ''}`}
                          style={{ left: `${pct}%` }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setTripleMonitorAngle(Math.round(optimalClamped));
                          }}
                        />
                      </div>
                    );
                  })()}
                </div>
                <Button
                  disabled={!isTripleMonitor || tripleMonitorAngle >= MAX_TRIPLE_MONITOR_ANGLE}
                  size="small"
                  fill="outline"
                  onClick={() => setTripleMonitorAngle(Math.min(MAX_TRIPLE_MONITOR_ANGLE, tripleMonitorAngle + 1))}
                >
                  +
                </Button>
              </div>
            </Form.Item>

            <Form.Item label={`${t("distanceToScreen")}: ${distanceToScreen} ${t("cm")}${gt7Mode ? ` (${t("autoAdjusted")})` : ''}${minPpdMode ? ` (\u2265 ${effectiveMinDistance}, ${t("limitedByMinPpd")})` : ''}`}>
              {/* <Input type="number" value={`${distanceToScreen}`} onChange={(e) => setDistanceToScreen(parseInt(e))} /> */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Button
                  disabled={gt7Mode || distanceToScreen <= effectiveMinDistance}
                  size="small"
                  fill="outline"
                  onClick={() => setDistanceToScreen(Math.max(effectiveMinDistance, distanceToScreen - 1))}
                >
                  -
                </Button>
                <div style={{ flex: 1 }}>
                  <Slider
                    disabled={gt7Mode}
                    value={distanceToSliderValue(distanceToScreen)}
                    min={SLIDER_VALUE_MIN}
                    max={SLIDER_VALUE_MAX}
                    popover={(value) => `${Math.max(effectiveMinDistance, Math.round(sliderValueToDistance(value)))} cm`}
                    onChange={(e) => setDistanceToScreen(Math.max(effectiveMinDistance, Math.round(sliderValueToDistance(e as number))))}
                  />
                </div>
                <Button
                  disabled={gt7Mode || distanceToScreen >= MAX_DISTANCE_TO_SCREEN}
                  size="small"
                  fill="outline"
                  onClick={() => setDistanceToScreen(Math.min(MAX_DISTANCE_TO_SCREEN, distanceToScreen + 1))}
                >
                  +
                </Button>
              </div>
            </Form.Item>

            <Form.Item label={`${t("monitorHeightOffset")}: ${monitorHeightOffset > 0 ? '+' : ''}${monitorHeightOffset} ${t("cm")}`}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Button
                  disabled={monitorHeightOffset <= MIN_MONITOR_HEIGHT_OFFSET}
                  size="small"
                  fill="outline"
                  onClick={() => setMonitorHeightOffset(Math.max(MIN_MONITOR_HEIGHT_OFFSET, monitorHeightOffset - 1))}
                >
                  -
                </Button>
                <div style={{ flex: 1 }}>
                  <Slider
                    value={monitorHeightOffset}
                    min={MIN_MONITOR_HEIGHT_OFFSET}
                    max={MAX_MONITOR_HEIGHT_OFFSET}
                    popover={(value) => `${value > 0 ? '+' : ''}${value} cm`}
                    onChange={(e) => setMonitorHeightOffset(e as number)}
                  />
                </div>
                <Button
                  disabled={monitorHeightOffset >= MAX_MONITOR_HEIGHT_OFFSET}
                  size="small"
                  fill="outline"
                  onClick={() => setMonitorHeightOffset(Math.min(MAX_MONITOR_HEIGHT_OFFSET, monitorHeightOffset + 1))}
                >
                  +
                </Button>
              </div>
              <div style={{ marginTop: '6px', fontSize: '12px', color: '#475569', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div>
                  {t("recommendedTilt")}:{' '}
                  <strong style={{ color: '#1677ff' }}>
                    {fovMetrics.recommendedTiltDeg > 0 ? '+' : ''}
                    {fovMetrics.recommendedTiltDeg.toFixed(1)}°
                  </strong>
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={applyMonitorTilt}
                    onChange={(e) => setApplyMonitorTilt(e.target.checked)}
                    style={{ width: '16px', height: '16px', cursor: 'pointer' }}
                  />
                  <span>{t("applyMonitorTilt")}</span>
                </label>
                {isTripleMonitor && Math.abs(fovMetrics.recommendedTiltDeg) > 6 && (
                  <div style={{ color: '#d97706', fontSize: '11px', lineHeight: '1.45' }}>
                    {t("tripleTiltHint")}
                  </div>
                )}
              </div>
            </Form.Item>
            <Form.Item label={`${t("screenSize")}: ${screenSize} ${t("inch")}`}>
              {/* <Input type="number" value={screenSize} onChange={setScreenSize} /> */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Button
                  disabled={screenSize <= MIN_SCREEN_SIZE}
                  size="small"
                  fill="outline"
                  onClick={() => setScreenSize(Math.max(MIN_SCREEN_SIZE, screenSize - 1))}
                >
                  -
                </Button>
                <div style={{ flex: 1 }}>
                  <Slider
                    value={screenSize}
                    min={MIN_SCREEN_SIZE}
                    max={MAX_SCREEN_SIZE}
                    popover
                    onChange={(e) => setScreenSize(e as number)}
                  />
                </div>
                <Button
                  disabled={screenSize >= MAX_SCREEN_SIZE}
                  size="small"
                  fill="outline"
                  onClick={() => setScreenSize(Math.min(MAX_SCREEN_SIZE, screenSize + 1))}
                >
                  +
                </Button>
              </div>
            </Form.Item>

            <div style={{ height: 88 }}>
              {showCustomAspectRatioInput ? (
                <Form.Item label={`${t("aspectRatio")}: ${aspectRatioA} : ${aspectRatioB}`}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', justifyContent: 'flex-start' }}>
                      <Input type="number" value={aspectRatioA} onChange={setAspectRatioA} style={{ width: '70px', '--text-align': 'center' }} />
                      <span style={{ lineHeight: '23px' }}>:</span>
                      <Input type="number" value={aspectRatioB} onChange={setAspectRatioB} style={{ width: '70px', '--text-align': 'center' }} />
                    </div>
                    <Button
                      fill="outline"
                      color="primary"
                      onClick={() => setShowCustomAspectRatioInput(false)}
                    >
                      {t("back")}
                    </Button>
                  </div>
                </Form.Item>
              ) : (
                <Form.Item label={`${t("aspectRatio")}: ${aspectRatioA} : ${aspectRatioB}`}>
                  <Selector
                    columns={4}
                    options={[
                      { value: "16:9", label: "16:9" },
                      { value: "21:9", label: "21:9" },
                      { value: "32:9", label: "32:9" },
                      { value: "0:0", label: t("custom") },
                    ]}
                    value={[`${aspectRatioA}:${aspectRatioB}`]}
                    onChange={(e: `${number}:${number}`[]) => {
                      if (e[0] === "0:0") {
                        setShowCustomAspectRatioInput(true);
                        return;
                      }
                      const values = e[0].split(":");
                      setAspectRatioA(parseInt(values[0]));
                      setAspectRatioB(parseInt(values[1]));
                    }}
                  />
                </Form.Item>
              )}
            </div>

            <div style={{ height: '158px' }}>
              {showCustomCurvatureInput ? (
                <Form.Item label={`${t("curvature")}: ${curvature > 0 ? `${curvature}0R` : t("flat")}`}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Input
                        type="number"
                        value={curvature === 0 ? "0" : `${curvature * 10}`}
                        onChange={(val) => setCurvature(parseInt(val) / 10)}
                        style={{ width: '100px', '--text-align': 'center' }}
                      />
                      <span>R</span>
                    </div>
                    <Button
                      fill="outline"
                      color="primary"
                      onClick={() => setShowCustomCurvatureInput(false)}
                    >
                      {t("back")}
                    </Button>
                  </div>
                </Form.Item>
              ) : (
                <Form.Item label={`${t("curvature")}: ${curvature > 0 ? `${curvature}0R` : t("flat")}`}>
                  <Selector
                    columns={4}
                    options={[
                      { value: 80, label: "800R" },
                      { value: 100, label: "1000R" },
                      { value: 150, label: "1500R" },
                      { value: 180, label: "1800R" },
                      { value: 230, label: "2300R" },
                      { value: 380, label: "3800R" },
                      { value: 0, label: t("flat") },
                      { value: -1, label: t("custom") },
                    ]}
                    value={[curvature]}
                    onChange={(e: number[]) => {
                      if (e[0] === -1) {
                        setShowCustomCurvatureInput(true);
                        return;
                      }
                      setCurvature(e[0]);
                    }}
                  />
                </Form.Item>
              )}
            </div>

            <div style={{ height: 118 }}>
              {showCustomResolutionInput || resolutionPresets.length === 0 ? (
                <Form.Item label={`${t("resolution")}: ${resolutionW} \u00d7 ${resolutionH} (${t("resolutionForPpd")})`}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', justifyContent: 'flex-start' }}>
                      <Input type="number" value={`${resolutionW}`} onChange={(val) => setResolutionW(parseInt(val) || 0)} style={{ width: '70px', '--text-align': 'center' }} />
                      <span style={{ lineHeight: '23px' }}>&times;</span>
                      <Input type="number" value={`${resolutionH}`} onChange={(val) => setResolutionH(parseInt(val) || 0)} style={{ width: '70px', '--text-align': 'center' }} />
                    </div>
                    <Button
                      fill="outline"
                      color="primary"
                      disabled={resolutionPresets.length === 0}
                      onClick={() => setShowCustomResolutionInput(false)}
                    >
                      {t("back")}
                    </Button>
                  </div>
                </Form.Item>
              ) : (
                <Form.Item label={`${t("resolution")}: ${resolutionW} \u00d7 ${resolutionH} (${t("resolutionForPpd")})`}>
                  <Selector
                    columns={2}
                    options={[
                      ...resolutionPresets.map((preset) => ({
                        value: preset,
                        label: preset.replace("x", "\u00d7"),
                      })),
                      { value: CUSTOM_RESOLUTION_VALUE, label: t("custom") },
                    ]}
                    value={[
                      resolutionPresets.includes(`${resolutionW}x${resolutionH}`)
                        ? `${resolutionW}x${resolutionH}`
                        : CUSTOM_RESOLUTION_VALUE,
                    ]}
                    onChange={(e: string[]) => {
                      if (e[0] === CUSTOM_RESOLUTION_VALUE) {
                        setShowCustomResolutionInput(true);
                        return;
                      }
                      const [w, h] = e[0].split("x").map(Number);
                      setResolutionW(w);
                      setResolutionH(h);
                    }}
                  />
                </Form.Item>
              )}
            </div>

            <Form.Item label={t("specialMode")}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input
                  type="checkbox"
                  checked={gt7Mode}
                  onChange={(e) => {
                    setGt7Mode(e.target.checked);
                    if (e.target.checked) setMinPpdMode(false);
                  }}
                  style={{ width: '20px', height: '20px', cursor: 'pointer' }}
                />
                <span>{t("gt7CockpitMode")}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px' }}>
                <input
                  type="checkbox"
                  checked={minPpdMode}
                  onChange={(e) => {
                    setMinPpdMode(e.target.checked);
                    if (e.target.checked) setGt7Mode(false);
                  }}
                  style={{ width: '20px', height: '20px', cursor: 'pointer' }}
                />
                <span>{t("minPpdMode")}</span>
                <Input
                  type="number"
                  disabled={!minPpdMode}
                  value={`${minPpd}`}
                  onChange={(val) => setMinPpd(Math.min(Math.max(parseInt(val) || MIN_MIN_PPD, MIN_MIN_PPD), MAX_MIN_PPD))}
                  style={{ width: '70px', '--text-align': 'center' }}
                />
                <span
                  role="button"
                  aria-label={t("ppd")}
                  aria-expanded={showPpdHint}
                  onClick={() => setShowPpdHint(!showPpdHint)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: '18px',
                    height: '18px',
                    flexShrink: 0,
                    borderRadius: '50%',
                    border: `1px solid ${HINT_ICON_COLOR}`,
                    color: HINT_ICON_COLOR,
                    fontSize: '12px',
                    lineHeight: 1,
                    cursor: 'pointer',
                    userSelect: 'none',
                  }}
                >
                  ?
                </span>
              </div>
              {showPpdHint && (
                <div style={{ marginTop: '8px', fontSize: '12px', color: '#999', lineHeight: '1.5', whiteSpace: 'pre-line' }}>
                  {t("ppdHint")}
                </div>
              )}
            </Form.Item>

          </Form>
          </div>

          <button
            type="button"
            className={styles.fab}
            aria-label={t("settings")}
            aria-expanded={showSettings}
            onClick={() => (showSettings ? closeSettings() : setSettingsMode("manual"))}
          >
            {showSettings ? '\u2715' : '\u2699'}
          </button>

        </div >
      </main >

      <footer className={styles.footer}>
        By <a href="https://github.com/nicholasxuu/">sanfen</a>
      </footer>
    </div >
  )
}

// disable SSR
export default dynamic(() => Promise.resolve(Home), { ssr: false })
