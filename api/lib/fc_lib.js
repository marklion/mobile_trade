const fs = require('fs');
const path = require('path');
const PizZip = require('pizzip');
const Docxtemplater = require('docxtemplater');
const { DOMParser, XMLSerializer } = require('@xmldom/xmldom');
const db_opt = require('../db_opt');
const sq = db_opt.get_sq();
const archiver = require('archiver');
const uuid = require('uuid');
function replace_content2pic(renderedZip, xmlContent, sig, orig_content, size_cm) {
    const imagePath = path.resolve('/database' + sig);
    let ret = xmlContent;
    if (fs.existsSync(imagePath)) {
        const imageBuffer = fs.readFileSync(imagePath);
        const ext = path.extname(imagePath) || '.png';
        const mediaName = `img_${uuid.v4()}${ext}`;
        // add image into the docx media folder
        renderedZip.file(`word/media/${mediaName}`, imageBuffer);

        // ensure document rels exists and add a relationship for the new image
        const relsPath = 'word/_rels/document.xml.rels';
        let relsXml = renderedZip.files[relsPath] ? renderedZip.files[relsPath].asText() : '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>';

        // find next available rId number
        let maxId = 0;
        for (const m of relsXml.matchAll(/Id="rId(\d+)"/g)) {
            const n = parseInt(m[1], 10);
            if (n > maxId) maxId = n;
        }
        const newIdNum = maxId + 1;
        const newRId = `rId${newIdNum}`;

        // append Relationship entry
        const relEntry = `<Relationship Id="${newRId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${mediaName}"/>`;
        relsXml = relsXml.replace('</Relationships>', `${relEntry}</Relationships>`);
        renderedZip.file(relsPath, relsXml);

        // size in EMU (1cm = 360000 EMU)
        const width_cm = (size_cm && size_cm.width) ? size_cm.width : 2;
        const height_cm = (size_cm && size_cm.height) ? size_cm.height : 0.7;
        const cx = width_cm * 360000;
        const cy = height_cm * 360000;

        // build drawing xml for a floating (anchor) picture placed above text (behindDoc="1")
        const drawingXml = `
        <w:r xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
          <w:rPr/>
          <w:drawing>
          <wp:inline distT="0" distB="0" distL="0" distR="0">
              <wp:extent cx="${cx}" cy="${cy}"/>
              <wp:docPr id="${newIdNum}" name="${mediaName}"/>
              <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
                <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
                  <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
                    <pic:nvPicPr>
                      <pic:cNvPr id="0" name="${mediaName}"/>
                      <pic:cNvPicPr/>
                    </pic:nvPicPr>
                    <pic:blipFill>
                      <a:blip r:embed="${newRId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/>
                      <a:stretch><a:fillRect/></a:stretch>
                    </pic:blipFill>
                    <pic:spPr>
                      <a:xfrm>
                        <a:off x="0" y="0"/>
                        <a:ext cx="${cx}" cy="${cy}"/>
                      </a:xfrm>
                      <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
                    </pic:spPr>
                  </pic:pic>
                </a:graphicData>
              </a:graphic>
            </wp:inline>
          </w:drawing>
        </w:r>`;

        // replace the text node containing orig_content with the drawing run
        function escapeForRegex(s) {
            return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        }
        const escaped = escapeForRegex(orig_content);
        const replacedXml = xmlContent.replace(new RegExp(`${escaped}</w:t>`, 'g'), `</w:t>${drawingXml}`);
        ret = replacedXml;
        // write back modified document.xml
        renderedZip.file('word/document.xml', replacedXml);
    }

    return ret;
}
function get_fc_content() {
    return [
        sq.models.field_check_item,
        sq.models.rbac_role,
        sq.models.stuff,
    ];
}
module.exports = {
    should_run_action: async function (action, plan) {
        let ret = true;
        let requirement;
        switch (action) {
            case 'call':
                requirement = 'require_before_call';
                break;
            case 'confirm':
                requirement = 'require_before_confirm';
                break;
            default:
                break;
        }
        if (requirement) {
            let fc_plan_tables = await this.get_all_fc_plan_table(plan);
            for (let index = 0; index < fc_plan_tables.length; index++) {
                const element = fc_plan_tables[index];
                if (element[requirement]) {
                    if (!element.fc_plan_table.finish_time) {
                        ret = false;
                        break;
                    }
                    else {
                        let all_pass = true;
                        element.fc_plan_table.fc_check_results.forEach(item => {
                            if (!item.pass_time) {
                                all_pass = false;
                            }
                        })
                        if (!all_pass) {
                            ret = false;
                            break;
                        }
                    }
                }
            }
        }

        return ret;
    },
    add_fc_table: async function (name, stuff_id) {
        let stuff = await sq.models.stuff.findByPk(stuff_id);
        let exist_fc_tables = await stuff.getField_check_tables({ where: { name: name } });
        if (exist_fc_tables.length > 0) {
            return;
        }
        let target_ft = await sq.models.field_check_table.create({ name: name });
        await target_ft.setStuff(stuff);
    },
    del_fc_table: async function (id) {
        let exist_fc = await this.get_fc_table(id);
        if (exist_fc) {
            await exist_fc.destroy();
        }
    },
    get_fc_table: async function (id, full = false) {
        let include_content = [];
        if (full) {
            include_content = get_fc_content();
        }

        return await sq.models.field_check_table.findByPk(id, {
            include: include_content,
        });
    },
    get_all_fc_table: async function (stuff_id, pageNo) {
        let stuff = await sq.models.stuff.findByPk(stuff_id);
        return {
            total: await stuff.countField_check_tables(),
            fc_table: await stuff.getField_check_tables({
                offset: 20 * pageNo,
                limit: 20,
                include: get_fc_content(),
            }),
        };
    },
    add_item2fc_table: async function (fc_id, item_name, need_input = false, need_photo = false) {
        let fc_table = await this.get_fc_table(fc_id);
        let exist_fc_item = await fc_table.getField_check_items({ where: { name: item_name } });
        if (exist_fc_item.length > 0) {
            return;
        }
        let new_one = await sq.models.field_check_item.create({
            name: item_name,
            need_input: !!need_input && !need_photo,
            need_photo: !!need_photo,
        });
        await new_one.setField_check_table(fc_table);
    },
    get_fc_item: async function (item_id) {
        return await sq.models.field_check_item.findByPk(item_id, {
            include: [{
                model: sq.models.field_check_table,
                include: [sq.models.stuff]
            }]
        });
    },
    del_fc_item: async function (item_id) {
        let exist_fc = await this.get_fc_item(item_id);
        if (exist_fc) {
            await exist_fc.destroy();
        }
    },
    set_fc_table_requirement: async function (fc_id, before_call, before_confirm) {
        let fc_table = await this.get_fc_table(fc_id);
        fc_table.require_before_call = before_call;
        fc_table.require_before_confirm = before_confirm;
        await fc_table.save();
    },
    get_fc_plan_table: async function (plan_id, pageNo) {
        let plan = await sq.models.plan.findByPk(plan_id);
        let ret = await this.get_all_fc_table(plan.stuffId, pageNo);
        for (let index = 0; index < ret.fc_table.length; index++) {
            const element = ret.fc_table[index];
            let fc_plan_tables = await element.getFc_plan_tables({
                where: {
                    planId: plan_id
                },
                include: [{
                    model: sq.models.fc_check_result,
                    include: [sq.models.field_check_item]
                }, sq.models.rbac_user]
            });
            if (fc_plan_tables.length === 1) {
                element.fc_plan_table = fc_plan_tables[0];
            } else if (fc_plan_tables.length > 1) {
                // 正常情况下唯一索引不会再让重复行出现；这里只作为存量数据的兜底：优先取已完成的，否则取最早的
                console.warn('检测到重复 fc_plan_table:', {
                    plan_id,
                    field_check_table_id: element.id,
                    fc_plan_table_ids: fc_plan_tables.map(item => item.id),
                });
                element.fc_plan_table = fc_plan_tables.find(item => item.finish_time) || fc_plan_tables[0];
            }
        }
        return { fc_plan_tables: ret.fc_table, total: ret.total };
    },
    prepare_empty_fc: async function (plan_id) {
        let plan = await sq.models.plan.findByPk(plan_id);
        let stuff = await plan.getStuff();
        let fc_tables = await stuff.getField_check_tables();
        for (let index = 0; index < fc_tables.length; index++) {
            const element = fc_tables[index];
            // (fieldCheckTableId, planId) 上有唯一索引兜底：并发补建时抢输的一方会收到 ER_DUP_ENTRY，
            // 回退为查询另一方刚建好的行即可，不再依赖事务隔离级别的 gap lock
            let fc_plan_table;
            try {
                [fc_plan_table] = await sq.models.fc_plan_table.findOrCreate({
                    where: { fieldCheckTableId: element.id, planId: plan_id },
                });
            } catch (e) {
                const dup_code = (e.parent && e.parent.code) || (e.original && e.original.code);
                if (dup_code !== 'ER_DUP_ENTRY') {
                    throw e;
                }
                fc_plan_table = await sq.models.fc_plan_table.findOne({
                    where: { fieldCheckTableId: element.id, planId: plan_id },
                });
            }
            if (!fc_plan_table) {
                throw { err_msg: '现场检查表补建失败' };
            }
            // 在主表行锁内补齐检查结果，避免并发请求重复补建
            await sq.transaction(async (new_t) => {
                const locked_fc_plan_table = await sq.models.fc_plan_table.findByPk(fc_plan_table.id, {
                    transaction: new_t,
                    lock: new_t.LOCK.UPDATE,
                });
                if (locked_fc_plan_table.finish_time) {
                    return;
                }
                let fc_items = await element.getField_check_items({ transaction: new_t });
                let exist_results = await fc_plan_table.getFc_check_results({
                    transaction: new_t,
                    lock: new_t.LOCK.UPDATE,
                });
                let exist_item_ids = new Set(exist_results.map(item => item.fieldCheckItemId));
                for (let j = 0; j < fc_items.length; j++) {
                    const item = fc_items[j];
                    if (!exist_item_ids.has(item.id)) {
                        await fc_plan_table.createFc_check_result({ fieldCheckItemId: item.id }, { transaction: new_t });
                    }
                }
            });
        }
    },
    get_all_fc_plan_table: async function (plan) {
        let pageNo = 0;
        let ret = [];
        let tmp_ret = [];
        do {
            tmp_ret = (await this.get_fc_plan_table(plan.id, pageNo)).fc_plan_tables;
            tmp_ret.forEach(item => {
                let tmp = item.toJSON()
                if (item.fc_plan_table) {
                    tmp.fc_plan_table = item.fc_plan_table.toJSON();
                }
                ret.push(tmp);
            });
            pageNo++;
        } while (tmp_ret.length > 0);

        return ret;
    },
    make_fc_for_export: async function (fc_plan_table, plan) {
        let ret = {};
        if (fc_plan_table.fc_plan_table) {
            ret._fc_photos = [];
            for (let index = 0; index < fc_plan_table.fc_plan_table.fc_check_results.length; index++) {
                const element = fc_plan_table.fc_plan_table.fc_check_results[index];
                if (element && element.field_check_item) {
                    let fc_content = element.pass_time ? '通过' : '未通过';
                    if (element.field_check_item.need_photo) {
                        if (element.input) {
                            const placeholder = `PIC${element.id}`;
                            fc_content = placeholder;
                            ret._fc_photos.push({ path: element.input, placeholder: placeholder });
                        } else {
                            fc_content = '未拍照';
                        }
                    } else if (element.field_check_item.need_input) {
                        fc_content = element.input ? element.input : '未填写';
                    }
                    ret[element.field_check_item.name] = fc_content;
                }
            }
            if (fc_plan_table.fc_plan_table.finish_time) {
                ret.finish_time = fc_plan_table.fc_plan_table.finish_time;

                try {
                    const rbac_user = fc_plan_table.fc_plan_table.rbac_user;
                    if (rbac_user && rbac_user.id) {
                        const user = await sq.models.rbac_user.findByPk(rbac_user.id, {
                            attributes: ['id', 'name', 'signature_pic']
                        });

                        if (user) {
                            ret.checker = user.name;
                            if (user.signature_pic) {
                                ret.user_signature = user.signature_pic;
                            }
                        }
                    } else if (rbac_user && rbac_user.name) {
                        ret.checker = rbac_user.name;
                        if (rbac_user.signature_pic) {
                            ret.user_signature = rbac_user.signature_pic;
                        }
                    }
                } catch (error) {
                    console.error('查询用户信息失败:', error);
                }
            }
            ret.table_name = fc_plan_table.name;
            ret.stuff_name = plan.stuff && plan.stuff.name;
            ret.company_name = plan.stuff && plan.stuff.company && plan.stuff.company.name;
            ret.main_vehicle = plan.main_vehicle && plan.main_vehicle.plate;
            ret.behind_vehicle = plan.behind_vehicle && plan.behind_vehicle.plate;
            ret.driver_signature = plan.driver && plan.driver.signature_pic;
            ret.driver_name = plan.driver && plan.driver.name;
            ret.seal_no = plan.seal_no;
            ret.count = plan.count;
            ret.p_time = plan.p_time;
            ret.m_time = plan.m_time;
            ret.p_weight = plan.p_weight == null ? '' : plan.p_weight.toFixed(2);
            ret.m_weight = plan.m_weight == null ? '' : plan.m_weight.toFixed(2);
            // 订单证件安检输入内容：模板中可用 {sc_info.安检项名称} 引用 sc_info 中同名项的输入值
            if (Array.isArray(plan.sc_info)) {
                ret.sc_info = {};
                plan.sc_info.forEach(item => {
                    if (item && item.name) {
                        ret.sc_info[item.name] = item.sc_content && item.sc_content.input ? item.sc_content.input : '';
                    }
                });
            }
        }
        if (!ret.finish_time) {
            ret = undefined;
        }


        return ret;
    },
    make_file_by_fc_result: async function (fc_result, template_path) {
        if (!fs.existsSync(template_path)) {
            throw new Error(`模板文件不存在: ${template_path}`);
        }

        const content = fs.readFileSync(template_path, 'binary');

        const zip = new PizZip(content);

        const doc = new Docxtemplater(zip, {
            parser: tag => ({
                get: s => s === '.' ? tag : tag.split('.').reduce((a, b) => a && a[b], s)
            }),
            xmlOptions: {
                parser: DOMParser,
                serializer: XMLSerializer
            },
            nullGetter: () => '',
        });

        const fc_photos = fc_result._fc_photos || [];
        delete fc_result._fc_photos;
        doc.setData(fc_result);

        try {
            doc.render();
        } catch (error) {
            console.error('文档渲染失败:', error);
            throw error;
        }

        const renderedZip = doc.getZip();
        let xmlContent = renderedZip.files['word/document.xml'].asText();

        // 处理检查人签名图片
        if (fc_result.user_signature && fc_result.checker) {
            xmlContent = replace_content2pic(renderedZip, xmlContent, fc_result.user_signature, fc_result.checker);
        }
        if (fc_result.driver_signature && fc_result.driver_name) {
            xmlContent = replace_content2pic(renderedZip, xmlContent, fc_result.driver_signature, fc_result.driver_name);
        }
        // 处理现场拍照检查项图片
        for (let index = 0; index < fc_photos.length; index++) {
            const photo = fc_photos[index];
            if (!photo.path || !photo.placeholder) {
                continue;
            }
            try {
                xmlContent = replace_content2pic(renderedZip, xmlContent, photo.path, photo.placeholder, { width: 6, height: 4.5 });
            } catch (error) {
                console.error('嵌入拍照图片失败:', photo.path, error);
            }
        }

        const safe_time = String(fc_result.finish_time || '').replace(/[:\s]/g, '_');
        let filename = `fc_${fc_result.main_vehicle || '无'}-${fc_result.behind_vehicle || '无'}-${safe_time}.docx`;
        let download_path = path.resolve('/database/uploads/', filename);

        const buf = renderedZip.generate({ type: 'nodebuffer' });
        fs.writeFileSync(download_path, buf);

        return download_path;
    },
    export_fc: async function (plans) {
        let filePaths = [];

        for (let index = 0; index < plans.length; index++) {
            const plan = plans[index];

            let fc_plan_tables = plan.fc_info;

            if (!fc_plan_tables || fc_plan_tables.length === 0) {
                continue;
            }

            for (let jndex = 0; jndex < fc_plan_tables.length; jndex++) {
                const fc_plan_table = fc_plan_tables[jndex];

                let fc_result_table = await this.make_fc_for_export(fc_plan_table, plan);

                if (fc_result_table) {
                    let template_path = fc_plan_table.template_path;

                    if (template_path) {
                        let full_template_path = '/database' + template_path;

                        if (fs.existsSync(full_template_path)) {
                            try {
                                let tmp_doc = await this.make_file_by_fc_result(fc_result_table, full_template_path);
                                filePaths.push(tmp_doc);
                            } catch (error) {
                                console.error('生成现场检查表失败:', fc_plan_table.name, error);
                            }
                        } else {
                            console.error('现场检查表模板文件不存在:', full_template_path, '表名:', fc_plan_table.name);
                        }
                    } else {
                        console.error('现场检查表未配置模板:', fc_plan_table.name || fc_plan_table.id);
                    }
                } else {
                    console.error('现场检查表未提交，跳过导出:', fc_plan_table && fc_plan_table.name);
                }
            }
        }

        if (filePaths.length === 0) {
            // 返回 'no' 让前端结束「正在导出」状态（空字符串会被当成仍在导出）
            return 'no';
        }

        let download_path = `/uploads/fc_${uuid.v4().split('-')[0]}.zip`;
        const outputPath = `/database${download_path}`;

        await new Promise((resolve, reject) => {
            const output = fs.createWriteStream(outputPath);
            const archive = archiver('zip', { zlib: { level: 9 } });

            output.on('close', () => {
                console.log('ZIP文件创建成功,大小:' + archive.pointer() + ' bytes');
                resolve();
            });
            output.on('error', reject);
            archive.on('error', reject);

            archive.pipe(output);
            filePaths.forEach((filePath) => {
                const absolutePath = path.resolve(filePath);
                try {
                    const matched = absolutePath.match(/fc_(.*)/);
                    const fileName = matched ? matched[1] : path.basename(absolutePath);
                    archive.file(absolutePath, { name: `现场检查表_${fileName}` });
                    console.log(`文件已添加到ZIP: ${absolutePath}`);
                } catch (err) {
                    console.error(`无法访问文件 ${absolutePath}: ${err.message}`);
                }
            });
            archive.finalize();
        });

        await Promise.all(filePaths.map(async (filePath) => {
            try {
                const absolutePath = path.resolve(filePath);
                await fs.promises.unlink(absolutePath);
                console.log(`文件已删除: ${absolutePath}`);
            } catch (err) {
                console.error(`无法删除文件 ${filePath}: ${err.message}`);
            }
        }));

        return download_path;
    },
    upload_fc_table_template: async function (fc_table_id, file_path) {
        let fc_table = await this.get_fc_table(fc_table_id);
        fc_table.template_path = file_path;
        await fc_table.save();
    },
}