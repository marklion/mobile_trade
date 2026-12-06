const fs = require('fs');
const uuid = require('uuid');
const plan_lib = require('./plan_lib');
const util_lib = require('./util_lib');
const protocol_lib = require('./protocol_lib');
const all_plugin = require('../plugin/all_plugin');
const ticket_pdf_lib = require('./ticket_pdf_lib');

async function get_ticket(plan_id, current_plan = undefined) {
    const orig_plan = current_plan || await util_lib.get_single_plan_by_id(plan_id);
    let plan = await plan_lib.replace_plan2archive(orig_plan);
    if (!plan) {
        plan = orig_plan;
    }
    const order_company_contact = orig_plan?.stuff?.company?.contact || plan?.stuff?.company?.contact || '';
    let delegate_name = '';
    let delegate_stamp_path = '';
    if (plan.delegate) {
        delegate_name = plan.delegate.name;
        delegate_stamp_path = plan.delegate.stamp_pic;
    }
    const extra_infos = [];
    plan.extra_info_contents.forEach((element) => {
        extra_infos.push({
            title: element.extra_info_config.title,
            content: element.content,
        });
    });
    let drop_address = '';
    if (plan.company.ticket_hasOrhasnt_place) {
        drop_address = plan.drop_address;
    } else {
        drop_address = null;
    }
    let complex_content = '[]';
    const complex_plugin = await all_plugin.get_plugin_by_name(plan.stuff.complex_plugin);
    if (complex_plugin) {
        const cc_array = [];
        const input_metas = complex_plugin.input_metas;
        const ci_object = JSON.parse(plan.complex_input || '{}');
        for (const meta of input_metas) {
            if (ci_object[meta.name] !== undefined) {
                cc_array.push({
                    label: meta.label,
                    content: ci_object[meta.name]
                });
            }
        }
        complex_content = JSON.stringify(cc_array);
    }
    let ocn = plan.stuff.company.name;
    if (plan.dispatch_config && plan.dispatch_config.ticket_title) {
        ocn = plan.dispatch_config.ticket_title;
    }

    return {
        id: plan.id,
        company_name: plan.company.name,
        company_contact: order_company_contact,
        order_company_name: ocn,
        plate: plan.main_vehicle.plate,
        behind_plate: plan.behind_vehicle.plate,
        ticket_no: plan.ticket_no,
        m_weight: plan.m_weight,
        m_time: plan.m_time,
        p_weight: plan.p_weight,
        p_time: plan.p_time,
        count: plan.count,
        seal_no: plan.seal_no,
        stamp_path: plan.stuff.company.stamp_pic,
        is_buy: plan.is_buy,
        trans_company_name: plan.trans_company_name,
        stuff_name: plan.stuff.name,
        coefficient: plan.stuff.coefficient,
        second_unit: plan.stuff.second_unit,
        second_unit_decimal: plan.stuff.second_unit_decimal,
        fw_info: plan.first_weight,
        sw_info: plan.second_weight,
        delegate_name: delegate_name,
        replace_weighingSheet: plan.stuff.company.global_replace_form?.replace_weighingSheet || '称重单',
        replace_count: plan.stuff.company.global_replace_form?.replace_count || '装载量',
        replace_fw_info: plan.stuff.company.global_replace_form?.replace_fw_info || '一次计量',
        replace_sw_info: plan.stuff.company.global_replace_form?.replace_sw_info || '二次计量',
        order_company: plan.stuff.company.global_replace_form?.order_company || '下单公司',
        transportation_company: plan.stuff.company.global_replace_form?.transportation_company || '运输公司',
        plan_sct_infos: plan.plan_sct_infos,
        delegate_stamp_path: delegate_stamp_path,
        extra_infos: extra_infos,
        drop_address: drop_address,
        replace_p_time: plan.stuff.company.global_replace_form?.replace_p_time || '过皮时间',
        replace_m_time: plan.stuff.company.global_replace_form?.replace_m_time || '过毛时间',
        replace_seal_no: plan.stuff.company.global_replace_form?.replace_seal_no || '封签号',
        complex_content: complex_content,
        need_protocol: protocol_lib.need_protocol(plan.stuff),
    };
}

async function render_ticket_png(ticket, options = {}) {
    const file_name = uuid.v4();
    const pdf_rel = '/uploads/ticket_' + file_name + '.pdf';
    const png_rel = '/uploads/ticket_' + file_name + '.png';
    const pdf_abs = '/database' + pdf_rel;
    const png_abs = '/database' + png_rel;
    try {
        await ticket_pdf_lib.render_ticket_pdf(ticket, pdf_abs, {
            is_internal: !!options.is_internal,
        });
        await ticket_pdf_lib.pdf_to_png(pdf_abs, png_abs, { dpi: 150 });
        return png_rel;
    } finally {
        try {
            await fs.promises.unlink(pdf_abs);
        } catch (e) {
            // ignore
        }
    }
}

module.exports = {
    get_ticket,
    render_ticket_png,
};
